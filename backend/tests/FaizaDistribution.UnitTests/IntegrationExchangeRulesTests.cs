using FaizaDistribution.Application;
using FaizaDistribution.Infrastructure;
using Xunit;

namespace FaizaDistribution.UnitTests;

public class IntegrationExchangeRulesTests
{
    const string Root = "/api/integration/v1";

    [Theory]
    [InlineData("PUT", "/counterparties/K-001", IntegrationScopes.CounterpartiesWrite)]
    [InlineData("PUT", "/counterparties/A%2FB", IntegrationScopes.CounterpartiesWrite)]
    [InlineData("GET", "/events/6f9619ff-8b86-d011-b42d-00c04fc964ff", IntegrationScopes.EventsRead)]
    [InlineData("POST", "/events/6f9619ff-8b86-d011-b42d-00c04fc964ff/acknowledgement", IntegrationScopes.AcknowledgementsWrite)]
    [InlineData("PUT", "/counterparties", null)]
    [InlineData("PUT", "/counterparties/A/B", null)]
    [InlineData("GET", "/events/not-a-guid", null)]
    [InlineData("POST", "/events/6f9619ff-8b86-d011-b42d-00c04fc964ff", null)]
    [InlineData("DELETE", "/events/6f9619ff-8b86-d011-b42d-00c04fc964ff/acknowledgement", null)]
    public void Parameterised_paths_have_scopes_and_everything_else_is_closed(string method, string path, string? scope) =>
        Assert.Equal(scope, IntegrationScopes.Required(method, Root + path));

    [Theory]
    [InlineData("/api/integration/v1/counterparties/K-001", "K-001")]
    [InlineData("/api/integration/v1/counterparties/A%2FB?x=1", "A/B")]
    [InlineData("/api/integration/v1/counterparties/A%252FB", "A%2FB")]
    [InlineData("/api/integration/v1/counterparties/%D0%9A-1/", "К-1")]
    public void External_id_is_decoded_once(string target, string expected)
    {
        Assert.True(IntegrationRules.TryExternalIdFromTarget(target, out var id));
        Assert.Equal(expected, id);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("/api/integration/v1/counterparties/")]
    [InlineData("/api/integration/v1/counterparties/..")]
    [InlineData("/api/integration/v1/counterparties/A/B")]
    public void Unexpected_address_is_rejected(string? target) => Assert.False(IntegrationRules.TryExternalIdFromTarget(target, out _));

    [Fact]
    public void Acknowledgement_keeps_only_the_field_of_its_status()
    {
        Assert.Equal(new IntegrationAckData("accepted", "1С-1", null), IntegrationRules.Acknowledgement(" Accepted ", " 1С-1 ", "ignored"));
        Assert.Equal(new IntegrationAckData("rejected", null, "Нет счёта"), IntegrationRules.Acknowledgement("rejected", "ignored", "Нет счёта"));
    }

    [Theory]
    [InlineData("accepted", null, null)]
    [InlineData("rejected", null, " ")]
    [InlineData("done", "1", null)]
    public void Incomplete_acknowledgement_is_refused(string status, string? number, string? error) =>
        Assert.Throws<BusinessException>(() => IntegrationRules.Acknowledgement(status, number, error));

    [Fact]
    public void Repeat_is_replayed_rejection_can_be_replaced_acceptance_cannot()
    {
        var accepted = new IntegrationAckData("accepted", "1", null);
        var rejected = new IntegrationAckData("rejected", null, "Нет счёта");
        Assert.Equal(IntegrationAckDecision.Create, IntegrationRules.Decide(null, accepted));
        Assert.Equal(IntegrationAckDecision.Replay, IntegrationRules.Decide(accepted, accepted with { }));
        Assert.Equal(IntegrationAckDecision.Replace, IntegrationRules.Decide(rejected, accepted));
        Assert.Equal(IntegrationAckDecision.Conflict, IntegrationRules.Decide(accepted, rejected));
        Assert.Equal(IntegrationAckDecision.Conflict, IntegrationRules.Decide(accepted, accepted with { ExternalNumber = "2" }));
    }

    [Fact]
    public void State_follows_configuration_alarm_age_and_rejections()
    {
        var now = new DateTime(2026, 1, 10, 12, 0, 0, DateTimeKind.Utc);
        Assert.Equal("not_configured", IntegrationRules.State(false, null, false, 0, now));
        Assert.Equal("offline", IntegrationRules.State(true, null, false, 0, now));
        Assert.Equal("offline", IntegrationRules.State(true, now.AddHours(-25), false, 0, now));
        Assert.Equal("offline", IntegrationRules.State(true, now, true, 3, now));
        Assert.Equal("errors", IntegrationRules.State(true, now, false, 1, now));
        Assert.Equal("ok", IntegrationRules.State(true, now.AddHours(-23), false, 0, now));
        Assert.True(IntegrationRules.AuthFailureActive(now, now.AddMinutes(-1)));
        Assert.False(IntegrationRules.AuthFailureActive(now.AddMinutes(-1), now));
    }

    [Fact]
    public void Denials_are_recorded_once_a_minute_per_client_and_reason()
    {
        var window = new IntegrationDenialWindow();
        var now = new DateTime(2026, 1, 10, 12, 0, 0, DateTimeKind.Utc);
        Assert.True(window.TryRecord(1, "invalid_secret", now));
        Assert.False(window.TryRecord(1, "invalid_secret", now.AddSeconds(30)));
        Assert.True(window.TryRecord(1, "client_deactivated", now));
        Assert.True(window.TryRecord(2, "invalid_secret", now));
        Assert.True(window.TryRecord(1, "invalid_secret", now.AddMinutes(1)));
    }
}
