namespace FaizaDistribution.Infrastructure.Settings;

/// <summary>Refresh token cookie settings, section <c>RefreshCookie</c>.</summary>
public sealed class RefreshCookieSettings
{
    public const string SectionName = "RefreshCookie";
    private const string DefaultSameSite = "Strict";
    private string? _sameSite;

    /// <summary>When not set, the cookie is secure exactly when the request came over HTTPS.</summary>
    public bool? Secure { get; set; }

    /// <summary>Strict, Lax or None. A null value in configuration falls back to Strict.</summary>
    public string SameSite { get => _sameSite ?? DefaultSameSite; set => _sameSite = value; }

    /// <summary>
    /// F-010: production-safe cookie — Secure and SameSite Strict or Lax. With SameSite=None the refresh cookie would be
    /// sent on cross-site requests and the CSRF guard would rest on the X-Faiza-Request header and Origin check alone.
    /// </summary>
    public bool IsProductionSafe =>
        Secure == true && (string.Equals(SameSite, "Strict", StringComparison.OrdinalIgnoreCase) || string.Equals(SameSite, "Lax", StringComparison.OrdinalIgnoreCase));
}
