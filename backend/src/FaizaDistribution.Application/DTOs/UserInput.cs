namespace FaizaDistribution.Application;

public sealed record UserInput(string? Login, string? Password, string? FullName, List<string> Roles, bool MustChangePassword = true, string? Email = null, string? ConfirmPassword = null, string? Phone = null, string? Phone2 = null,
    string? Position = null, string? Department = null, string? AddressCity = null, string? AddressStreet = null, string? AddressBuilding = null, string? AddressApartment = null);
