namespace FaizaDistribution.Application;

public sealed record ReconciliationFinding(string Code, DateOnly? Date, decimal Expected, decimal Actual, string? Number);
