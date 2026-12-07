namespace FaizaDistribution.Application;

public sealed record ClosedShiftReconciliation(
    long ShiftId,
    string? Number,
    DateOnly Date,
    decimal? ExpectedBalance,
    decimal? ClosingBalance,
    decimal? RecordedDifference,
    string DifferenceStatus,
    bool LedgerMatches);
