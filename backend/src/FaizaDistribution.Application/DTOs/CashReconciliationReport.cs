namespace FaizaDistribution.Application;

public sealed record CashReconciliationReport(
    long CashboxId,
    DateOnly From,
    DateOnly To,
    CashReconciliationTotals Ledger,
    CashReconciliationTotals Cashbook,
    decimal BalanceApiClosing,
    decimal CashbookTrendClosing,
    IReadOnlyList<ClosedShiftReconciliation> ClosedShifts,
    IReadOnlyList<ReconciliationFinding> Findings,
    bool IsReconciled);
