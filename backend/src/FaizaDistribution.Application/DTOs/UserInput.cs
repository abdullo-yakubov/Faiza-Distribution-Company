namespace FaizaDistribution.Application;

public sealed record UserInput(string? Login, string? Password, string? FullName, List<string> Roles, bool MustChangePassword = true, string? Email = null, string? ConfirmPassword = null, string? Phone = null, string? Phone2 = null);
