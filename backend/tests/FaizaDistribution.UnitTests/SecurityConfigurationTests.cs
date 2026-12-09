using System.Security.Cryptography;
using FaizaDistribution.Infrastructure;
using FaizaDistribution.Infrastructure.Settings;
using Xunit;

namespace FaizaDistribution.UnitTests;

/// <summary>F-010: фактические параметры хеширования паролей и cookie, на которые опирается защита от CSRF.</summary>
public sealed class SecurityConfigurationTests
{
    [Theory]
    [InlineData(true, "Strict", true)]
    [InlineData(true, "lax", true)]
    [InlineData(true, "None", false)]
    [InlineData(false, "Strict", false)]
    [InlineData(null, "Strict", false)]
    public void ProductionRefreshCookieMustBeSecureAndSameSite(bool? secure, string sameSite, bool safe) =>
        Assert.Equal(safe, new RefreshCookieSettings { Secure = secure, SameSite = sameSite }.IsProductionSafe);

    [Fact]
    public void PasswordHashIsSaltedPbkdf2Sha512With600kIterations()
    {
        var stored = Password.Hash("Pass12345word");
        var parts = stored.Split(':');
        Assert.Equal(2, parts.Length);
        var salt = Convert.FromBase64String(parts[0]);
        Assert.Equal(16, salt.Length);
        Assert.Equal(32, Convert.FromBase64String(parts[1]).Length);
        // Тот же результат даёт только PBKDF2-HMAC-SHA512 с 600 000 итераций (OWASP 2023: не менее 210 000).
        Assert.Equal(parts[1], Convert.ToBase64String(Rfc2898DeriveBytes.Pbkdf2("Pass12345word", salt, 600_000, HashAlgorithmName.SHA512, 32)));
        Assert.NotEqual(stored, Password.Hash("Pass12345word"));
        Assert.True(Password.Verify("Pass12345word", stored));
        Assert.False(Password.Verify("Pass12345wore", stored));
        Assert.False(Password.VerifyOrDecoy("Pass12345word", null));
    }
}
