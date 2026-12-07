namespace FaizaDistribution.Application;

public sealed record FinancialPeriodCloseInput(long? BranchId, string Kind, DateOnly StartDate, DateOnly EndDate, string? Note);
public sealed record FinancialPeriodReopenInput(string Reason);
