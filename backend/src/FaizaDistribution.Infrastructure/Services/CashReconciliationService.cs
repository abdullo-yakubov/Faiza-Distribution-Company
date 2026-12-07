using FaizaDistribution.Application;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Infrastructure;

public sealed class CashReconciliationService(CashDb db, IBalanceService balances) : ICashReconciliationService
{
    public async Task<CashReconciliationReport> Reconcile(long cashboxId, DateOnly from, DateOnly to, CancellationToken ct = default)
    {
        var period = await balances.PeriodAsync([cashboxId], from, to, ct);
        var ledger = new CashReconciliationTotals(period.Opening, period.Activation, period.Income, period.Expense, period.Closing);
        var cashbook = new CashReconciliationTotals(period.Opening, period.Activation, period.Income, period.Expense,
            CashReconciliationRules.Closing(period.Opening, period.Activation, period.Income, period.Expense));
        var balanceApi = await balances.AtAsync(cashboxId, to, ct);
        var trend = await balances.TrendAsync([cashboxId], from, to, ct);
        var trendClosing = trend[^1].Balance;
        var balancesByDate = trend.ToDictionary(x => x.Date, x => x.Balance);
        var shifts = await db.Shifts.AsNoTracking()
            .Where(x => x.CashboxId == cashboxId && x.Status == "closed" && x.Date >= from && x.Date <= to)
            .OrderBy(x => x.Date).ThenBy(x => x.Id)
            .Select(x => new { x.Id, x.Number, x.Date, x.ClosingBalance, x.ClosingDifference, x.DifferenceStatus })
            .ToListAsync(ct);
        var closedShifts = shifts.Select(x =>
        {
            var expected = balancesByDate.GetValueOrDefault(x.Date);
            return new ClosedShiftReconciliation(x.Id, x.Number, x.Date, expected, x.ClosingBalance,
                x.ClosingDifference, x.DifferenceStatus, CashReconciliationRules.ClosedShiftMatches(expected, x.ClosingBalance, x.ClosingDifference));
        }).ToList();

        var findings = new List<ReconciliationFinding>();
        AddDifference(findings, "ledger_cashbook_opening", ledger.Opening, cashbook.Opening);
        AddDifference(findings, "ledger_cashbook_activations", ledger.Activations, cashbook.Activations);
        AddDifference(findings, "ledger_cashbook_income", ledger.Income, cashbook.Income);
        AddDifference(findings, "ledger_cashbook_expense", ledger.Expense, cashbook.Expense);
        AddDifference(findings, "ledger_cashbook_closing", ledger.Closing, cashbook.Closing);
        AddDifference(findings, "ledger_balance_api_closing", ledger.Closing, balanceApi);
        AddDifference(findings, "ledger_cashbook_trend_closing", ledger.Closing, trendClosing);

        foreach (var shift in closedShifts)
        {
            if (!shift.LedgerMatches)
                findings.Add(new("closed_shift_ledger_mismatch", shift.Date, shift.ExpectedBalance ?? 0m,
                    (shift.ClosingBalance ?? 0m) - (shift.RecordedDifference ?? 0m), shift.Number));
            if (shift.DifferenceStatus is "pending" or "rejected")
                findings.Add(new("closed_shift_difference_unresolved", shift.Date, 0m,
                    shift.RecordedDifference ?? 0m, shift.Number));
        }

        return new CashReconciliationReport(cashboxId, from, to, ledger, cashbook, balanceApi, trendClosing,
            closedShifts, findings, findings.Count == 0);
    }

    static void AddDifference(List<ReconciliationFinding> findings, string code, decimal expected, decimal actual)
    {
        if (expected != actual) findings.Add(new(code, null, expected, actual, null));
    }
}
