namespace FaizaDistribution.Infrastructure.Settings;

/// <summary>Organisation security policy, section <c>Security</c>.</summary>
public sealed class SecuritySettings
{
    public const string SectionName = "Security";
    public const string AllRoles = "admin,accountant,cashier,manager,auditor,treasurer";
    private string? _twoFactorRoles;

    /// <summary>Every employee in <see cref="TwoFactorRoles"/> must set up a second factor before working.</summary>
    public bool RequireTwoFactor { get; set; }

    /// <summary>The administrator manages people and settings but cannot work with money.</summary>
    public bool SeparateAdminDuties { get; set; }

    /// <summary>When false, an administrator issues a one-time reset link instead of typing a password. Not set means allowed.</summary>
    public bool? AllowAdminPasswordSet { get; set; }

    public bool AdminCanSetPassword => AllowAdminPasswordSet ?? true;

    /// <summary>Comma-separated role codes that need a second factor; narrow it only for a training stand.</summary>
    public string TwoFactorRoles { get => _twoFactorRoles ?? AllRoles; set => _twoFactorRoles = value; }

    /// <summary>
    /// F-009: window (seconds, 0..60; not set = 0, strict) in which a just-rotated refresh token presented by a parallel
    /// tab gets 409 refresh_superseded instead of revoking every session. No tokens are issued inside the window.
    /// </summary>
    public int? RefreshRaceGraceSeconds { get; set; }
}
