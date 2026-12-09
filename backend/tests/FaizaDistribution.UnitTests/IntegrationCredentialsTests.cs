using FaizaDistribution.Domain;
using FaizaDistribution.Infrastructure;
using Xunit;

namespace FaizaDistribution.UnitTests;

/// <summary>F-013 / D-V11-009: секреты служебных клиентов, ротация с двумя секретами, области доступа и лимит.</summary>
public sealed class IntegrationCredentialsTests
{
    private static readonly DateTime Now = new(2026, 12, 9, 10, 0, 0, DateTimeKind.Utc);

    private static (IntegrationClient Client, string Secret) NewClient()
    {
        var client = new IntegrationClient { ClientId = IntegrationCredentials.NewClientId(), System = "1c", Scopes = [IntegrationScopes.EventsRead] };
        var secret = IntegrationCredentials.NewSecret();
        IntegrationCredentials.Issue(client, secret, Now);
        return (client, secret);
    }

    [Fact]
    public void SecretIsStoredOnlyAsHash()
    {
        var (client, secret) = NewClient();
        Assert.DoesNotContain(secret[4..], client.SecretHash, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(64, client.SecretHash.Length);
        Assert.Equal(secret[^4..], client.SecretHint);
        Assert.Equal(IntegrationSecretMatch.Current, IntegrationCredentials.Verify(client, secret, Now));
    }

    [Fact]
    public void WrongSecretIsRejected()
    {
        var (client, _) = NewClient();
        Assert.Equal(IntegrationSecretMatch.None, IntegrationCredentials.Verify(client, IntegrationCredentials.NewSecret(), Now));
    }

    [Fact]
    public void RotationKeepsTwoSecretsInsideWindowOnly()
    {
        var (client, old) = NewClient();
        var fresh = IntegrationCredentials.Rotate(client, Now, TimeSpan.FromHours(2));
        Assert.Equal(IntegrationSecretMatch.Current, IntegrationCredentials.Verify(client, fresh, Now.AddHours(1)));
        Assert.Equal(IntegrationSecretMatch.Previous, IntegrationCredentials.Verify(client, old, Now.AddHours(1)));
        Assert.Equal(IntegrationSecretMatch.None, IntegrationCredentials.Verify(client, old, Now.AddHours(2)));
        Assert.Equal(IntegrationSecretMatch.Current, IntegrationCredentials.Verify(client, fresh, Now.AddHours(3)));
    }

    [Fact]
    public void ThirdSecretIsNotIssuedWhileRotationIsPending()
    {
        var (client, _) = NewClient();
        IntegrationCredentials.Rotate(client, Now, TimeSpan.FromHours(2));
        Assert.Throws<InvalidOperationException>(() => IntegrationCredentials.Rotate(client, Now.AddMinutes(5), TimeSpan.FromHours(2)));
        // После окна (или досрочного завершения) ротацию можно повторить.
        IntegrationCredentials.Rotate(client, Now.AddHours(3), TimeSpan.FromHours(1));
    }

    [Fact]
    public void FinishRotationRevokesPreviousSecretImmediately()
    {
        var (client, old) = NewClient();
        IntegrationCredentials.Rotate(client, Now, TimeSpan.FromHours(24));
        IntegrationCredentials.FinishRotation(client);
        Assert.Equal(IntegrationSecretMatch.None, IntegrationCredentials.Verify(client, old, Now.AddMinutes(1)));
        Assert.False(IntegrationCredentials.RotationPending(client, Now));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    [InlineData(169)]
    public void RotationWindowIsBounded(int hours)
    {
        var (client, _) = NewClient();
        Assert.Throws<ArgumentOutOfRangeException>(() => IntegrationCredentials.Rotate(client, Now, TimeSpan.FromHours(hours)));
    }

    [Fact]
    public void DeactivatedClientIsRejectedWithEitherSecret()
    {
        var (client, old) = NewClient();
        var fresh = IntegrationCredentials.Rotate(client, Now, TimeSpan.FromHours(2));
        IntegrationCredentials.Deactivate(client, Now);
        Assert.Equal(IntegrationSecretMatch.None, IntegrationCredentials.Verify(client, fresh, Now));
        Assert.Equal(IntegrationSecretMatch.None, IntegrationCredentials.Verify(client, old, Now));
        Assert.Throws<InvalidOperationException>(() => IntegrationCredentials.Rotate(client, Now, TimeSpan.FromHours(1)));
    }

    [Fact]
    public void HeaderIsParsedStrictly()
    {
        var id = IntegrationCredentials.NewClientId();
        var secret = IntegrationCredentials.NewSecret();
        Assert.True(IntegrationCredentials.TryParse($"Integration {id}.{secret}", out var parsedId, out var parsedSecret));
        Assert.Equal((id, secret), (parsedId, parsedSecret));
        Assert.False(IntegrationCredentials.TryParse($"Bearer {id}.{secret}", out _, out _));
        Assert.False(IntegrationCredentials.TryParse($"Integration {id}", out _, out _));
        Assert.False(IntegrationCredentials.TryParse($"Integration {id}.{secret}x", out _, out _));
        Assert.False(IntegrationCredentials.TryParse($"Integration ../{id}.{secret}", out _, out _));
        Assert.False(IntegrationCredentials.TryParse(null, out _, out _));
    }

    [Theory]
    [InlineData("GET", "/api/integration/v1/contract", IntegrationScopes.ContractRead)]
    [InlineData("POST", "/api/integration/v1/counterparties", IntegrationScopes.CounterpartiesWrite)]
    [InlineData("POST", "/api/integration/v1/settlements/", IntegrationScopes.SettlementsWrite)]
    [InlineData("GET", "/api/integration/v1/payments", IntegrationScopes.PaymentsRead)]
    [InlineData("GET", "/api/integration/v1/events", IntegrationScopes.EventsRead)]
    [InlineData("GET", "/api/integration/v1/exchanges", IntegrationScopes.ExchangesRead)]
    [InlineData("GET", "/api/integration/v1/counterparties", null)]
    [InlineData("DELETE", "/api/integration/v1/settlements", null)]
    [InlineData("GET", "/api/operations", null)]
    [InlineData("GET", "/api/integration/v1/unknown", null)]
    public void EveryRouteMapsToExactlyOneScopeOrIsClosed(string method, string path, string? scope) =>
        Assert.Equal(scope, IntegrationScopes.Required(method, path));

    [Fact]
    public void ScopesAreValidatedAndOrdered()
    {
        Assert.Equal([IntegrationScopes.ContractRead, IntegrationScopes.EventsRead], IntegrationScopes.Normalize(["events:read", " CONTRACT:READ ", "events:read"])!);
        Assert.Null(IntegrationScopes.Normalize([]));
        Assert.Null(IntegrationScopes.Normalize(null));
        Assert.Null(IntegrationScopes.Normalize(["events:read", "admin:*"]));
    }

    [Fact]
    public void ThrottleLimitsEachClientPerMinute()
    {
        var throttle = new IntegrationClientThrottle();
        Assert.True(throttle.TryAcquire(1, 2, Now));
        Assert.True(throttle.TryAcquire(1, 2, Now.AddSeconds(10)));
        Assert.False(throttle.TryAcquire(1, 2, Now.AddSeconds(20)));
        Assert.True(throttle.TryAcquire(2, 2, Now.AddSeconds(20)));
        Assert.True(throttle.TryAcquire(1, 2, Now.AddMinutes(1)));
    }
}
