namespace FaizaDistribution.Application;

/// <summary>F-013: создание служебного клиента Integration API (секрет возвращается один раз).</summary>
public sealed record IntegrationClientInput(string? Name, string? System, Guid? ServiceUserId, string[]? Scopes, int? RateLimitPerMinute);
