using FaizaDistribution.Application;
using FaizaDistribution.Application.Analytics;
using FaizaDistribution.Domain;
using FaizaDistribution.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Api;

/// <summary>
/// Read-only management summaries (executive, finance, branches). Every figure comes from posted documents in the
/// caller's branch scope; amounts of different currencies are never added together.
/// </summary>
public static partial class EnterpriseApi
{
    sealed record Money_(string Currency, decimal Cash, decimal Bank, decimal Income, decimal Expense);

    static void MapCommandCenter(WebApplication app)
    {
        var g = app.MapGroup("/api/command-center");

        g.MapGet("/executive", async (HttpContext ctx, CashDb db, IBalanceService balances, IBankingService banking) =>
        {
            var ct = ctx.RequestAborted;
            var branches = await PermissionAccess.Branches(ctx, db, "executive.read");
            var today = Local.Today;
            var from = new DateOnly(today.Year, today.Month, 1);
            var currency = await db.Organizations.Select(x => x.Currency).FirstAsync(ct);
            var money = await MoneyByCurrency(db, balances, banking, branches, from, today, ct);
            var debts = await db.Settlements.AsNoTracking().Visible(branches).Outstanding()
                .Select(x => new { x.Direction, x.DueDate, Open = x.TotalAmount - x.PaidAmount }).ToListAsync(ct);
            var sales = await SalesByBranch(db, branches, from, today, ct);
            var names = await db.Branches.AsNoTracking().Where(b => branches == null || branches.Contains(b.Id))
                .OrderBy(b => b.Name).Select(b => new { b.Id, b.Name }).ToListAsync(ct);
            var objectives = await (await VisibleObjectives(ctx, db)).Where(o => o.Status != "cancelled")
                .Select(o => new { o.Id, o.Title, o.Current, o.Target, o.Unit, o.DueDate, o.Status }).ToListAsync(ct);
            var pending = await PendingApprovals(db, branches, ct);
            var overdueDebt = debts.Where(d => d.Direction == "receivable" && d.DueDate < today).Sum(d => d.Open);
            var overdueObjectives = objectives.Count(o => o.Status == "active" && o.DueDate < today);
            var alerts = new List<object>();
            if (overdueDebt > 0) alerts.Add(new { code = "overdue_receivables", amount = (decimal?)overdueDebt, count = (int?)null });
            if (overdueObjectives > 0) alerts.Add(new { code = "overdue_objectives", amount = (decimal?)null, count = (int?)overdueObjectives });
            foreach (var low in money.Where(m => m.Cash < 0 || m.Bank < 0))
                alerts.Add(new { code = "negative_balance", amount = (decimal?)Math.Min(low.Cash, low.Bank), count = (int?)null });
            return Results.Ok(new
            {
                from, to = today, currency,
                money,
                revenue = sales.Values.Sum(),
                // Product cost is not recorded, so a margin cannot be computed without inventing it.
                margin = (decimal?)null,
                receivable = debts.Where(d => d.Direction == "receivable").Sum(d => d.Open),
                payable = debts.Where(d => d.Direction == "payable").Sum(d => d.Open),
                overdueReceivable = overdueDebt,
                branches = names.Select(b => new { b.Id, b.Name, sales = sales.GetValueOrDefault(b.Id) }),
                objectives = objectives.OrderBy(o => o.DueDate).Take(10),
                pendingApprovals = pending,
                alerts,
            });
        }).RequirePermission("executive.read");

        g.MapGet("/finance", async (HttpContext ctx, CashDb db, IBalanceService balances, IBankingService banking) =>
        {
            var ct = ctx.RequestAborted;
            var branches = await PermissionAccess.Branches(ctx, db, "finance.read");
            var today = Local.Today;
            var from = new DateOnly(today.Year, today.Month, 1);
            var currency = await db.Organizations.Select(x => x.Currency).FirstAsync(ct);
            var money = await MoneyByCurrency(db, balances, banking, branches, from, today, ct);

            var debts = await db.Settlements.AsNoTracking().Visible(branches).Outstanding()
                .Select(x => new { x.Direction, x.DueDate, Open = x.TotalAmount - x.PaidAmount }).ToListAsync(ct);

            var budgets = await db.Budgets.AsNoTracking()
                .Where(b => b.Month == from && (branches == null || b.BranchId != null && branches.Contains(b.BranchId.Value))).ToListAsync(ct);
            // Budgets are kept in the organization currency, so only cashboxes of that currency are compared.
            var spent = await (from o in db.Operations.AsNoTracking()
                               join c in db.Cashboxes on o.CashboxId equals c.Id
                               where o.Status == "posted" && o.Type == "expense" && o.TransferId == null && !o.IsReversal && o.ReversalId == null
                                     && o.Date >= @from && o.Date <= today && c.Currency.Code == currency && (branches == null || branches.Contains(c.BranchId))
                               group o by new { c.BranchId, o.CategoryId } into x
                               select new { x.Key.BranchId, x.Key.CategoryId, Amount = x.Sum(o => o.Amount) }).ToListAsync(ct);
            var categories = await db.Categories.AsNoTracking().ToDictionaryAsync(x => x.Id, x => x.Name, ct);
            var branchNames = await db.Branches.AsNoTracking().ToDictionaryAsync(x => x.Id, x => x.Name, ct);
            var variance = budgets.Select(b =>
            {
                var actual = spent.Where(s => s.CategoryId == b.CategoryId && (b.BranchId == null || s.BranchId == b.BranchId)).Sum(s => s.Amount);
                return new
                {
                    branch = b.BranchId is { } id ? branchNames.GetValueOrDefault(id) : null,
                    category = categories.GetValueOrDefault(b.CategoryId), budget = b.Amount, actual, remaining = b.Amount - actual,
                };
            }).OrderBy(x => x.remaining).ToList();

            var horizon = today.AddDays(30);
            var planned = await db.PlannedPayments.AsNoTracking()
                .Where(p => p.Status == "planned" && p.Date >= today && p.Date <= horizon && (branches == null || p.BranchId != null && branches.Contains(p.BranchId.Value)))
                .GroupBy(p => new { p.Date, p.Direction }).Select(x => new { x.Key.Date, x.Key.Direction, Amount = x.Sum(p => p.Amount) }).ToListAsync(ct);

            var queue = await db.PaymentRequests.AsNoTracking()
                .Where(r => (r.Status == "pending_approval" || r.Status == "approved") && (branches == null || branches.Contains(r.BankAccount.BranchId)))
                .OrderBy(r => r.Date).Take(100)
                .Select(r => new { r.Id, r.Number, r.Date, r.Amount, currency = r.BankAccount.Currency.Code, r.Status, r.Description }).ToListAsync(ct);

            return Results.Ok(new
            {
                from, to = today, currency, money,
                receivableAging = FinancialSignals.Aging(debts.Where(d => d.Direction == "receivable").Select(d => (d.DueDate, d.Open)), today),
                payableAging = FinancialSignals.Aging(debts.Where(d => d.Direction == "payable").Select(d => (d.DueDate, d.Open)), today),
                variance,
                forecast = planned.GroupBy(p => p.Date).OrderBy(x => x.Key).Select(x => new
                {
                    date = x.Key,
                    inflow = x.Where(p => p.Direction == "inflow").Sum(p => p.Amount),
                    outflow = x.Where(p => p.Direction == "outflow").Sum(p => p.Amount),
                }),
                paymentQueue = queue,
            });
        }).RequirePermission("finance.read");

        g.MapGet("/branches", async (HttpContext ctx, CashDb db) =>
        {
            var ct = ctx.RequestAborted;
            var branches = await PermissionAccess.Branches(ctx, db, "branches.read");
            var today = Local.Today;
            var from = new DateOnly(today.Year, today.Month, 1);
            var rows = await db.Branches.AsNoTracking().Where(b => branches == null || branches.Contains(b.Id)).OrderBy(b => b.Name)
                .Select(b => new
                {
                    b.Id, b.Name, b.City, b.Active,
                    cashboxes = db.Cashboxes.Count(c => c.BranchId == b.Id && c.Active),
                    warehouses = db.Set<Warehouse>().Count(w => w.BranchId == b.Id && w.Active),
                    staff = db.CashAccess.Where(a => db.Cashboxes.Any(c => c.Id == a.CashboxId && c.BranchId == b.Id)
                        && db.Users.Any(u => u.Id == a.UserId && u.Active)).Select(a => a.UserId).Distinct().Count(),
                    openOrders = db.SalesOrders.Count(o => o.Warehouse.BranchId == b.Id && (o.Status == "confirmed" || o.Status == "reserved" || o.Status == "partially_shipped")),
                    activeTrips = db.DeliveryTrips.Count(t => t.BranchId == b.Id && (t.Status == "planned" || t.Status == "loading" || t.Status == "in_progress")),
                }).ToListAsync(ct);
            var sales = await SalesByBranch(db, branches, from, today, ct);
            return Results.Ok(new
            {
                from, to = today, currency = await db.Organizations.Select(x => x.Currency).FirstAsync(ct),
                items = rows.Select(b => new { b.Id, b.Name, b.City, b.Active, b.cashboxes, b.warehouses, b.staff, b.openOrders, b.activeTrips, sales = sales.GetValueOrDefault(b.Id) }),
            });
        }).RequirePermission("branches.read");
    }

    static async Task<List<Money_>> MoneyByCurrency(CashDb db, IBalanceService balances, IBankingService banking, long[]? branches, DateOnly from, DateOnly to, CancellationToken ct)
    {
        var boxes = await db.Cashboxes.AsNoTracking().Where(c => branches == null || branches.Contains(c.BranchId))
            .Select(c => new { c.Id, Code = c.Currency.Code }).ToListAsync(ct);
        var accounts = await db.BankAccounts.AsNoTracking().Where(a => branches == null || branches.Contains(a.BranchId))
            .Select(a => new { a.Id, Code = a.Currency.Code }).ToListAsync(ct);
        var bank = await banking.Balances([.. accounts.Select(a => a.Id)], to, ct);
        var result = new List<Money_>();
        foreach (var code in boxes.Select(x => x.Code).Concat(accounts.Select(x => x.Code)).Distinct().Order())
        {
            var period = await balances.PeriodAsync([.. boxes.Where(x => x.Code == code).Select(x => x.Id)], from, to, ct);
            result.Add(new(code, period.Closing, accounts.Where(a => a.Code == code).Sum(a => bank.GetValueOrDefault(a.Id)), period.Income, period.Expense));
        }
        return result;
    }

    /// <summary>Shipped goods that were not returned, by the branch of the shipping warehouse.</summary>
    static async Task<Dictionary<long, decimal>> SalesByBranch(CashDb db, long[]? branches, DateOnly from, DateOnly to, CancellationToken ct)
    {
        var shipped = await (from s in db.Shipments.AsNoTracking()
                             join w in db.Set<Warehouse>() on s.WarehouseId equals w.Id
                             where s.Status != "returned" && s.Date >= @from && s.Date <= to && (branches == null || branches.Contains(w.BranchId))
                             group s by w.BranchId into x
                             select new { x.Key, Amount = x.Sum(s => s.Amount) }).ToDictionaryAsync(x => x.Key, x => x.Amount, ct);
        // Partial customer returns reduce revenue; fully returned shipments are already excluded above.
        var returned = await (from r in db.CustomerReturns.AsNoTracking()
                              join s in db.Shipments.AsNoTracking() on r.ShipmentId equals s.Id
                              join w in db.Set<Warehouse>() on s.WarehouseId equals w.Id
                              where s.Status != "returned" && r.Date >= @from && r.Date <= to && (branches == null || branches.Contains(w.BranchId))
                              group r by w.BranchId into x
                              select new { x.Key, Amount = x.Sum(r => r.Amount) }).ToDictionaryAsync(x => x.Key, x => x.Amount, ct);
        foreach (var (branch, amount) in returned) shipped[branch] = shipped.GetValueOrDefault(branch) - amount;
        return shipped;
    }

    static async Task<object> PendingApprovals(CashDb db, long[]? branches, CancellationToken ct) => new
    {
        cash = await db.Operations.CountAsync(o => o.Status == "pending_approval" && (branches == null || db.Cashboxes.Any(c => c.Id == o.CashboxId && branches.Contains(c.BranchId))), ct),
        transfers = await db.Transfers.CountAsync(t => t.Status == TransferApprovalRules.Pending && (branches == null || db.Cashboxes.Any(c => c.Id == t.SourceCashboxId && branches.Contains(c.BranchId))), ct),
        payments = await db.PaymentRequests.CountAsync(r => r.Status == "pending_approval" && (branches == null || branches.Contains(r.BankAccount.BranchId)), ct),
        purchases = await db.PurchaseRequests.CountAsync(r => r.Status == "pending" && (branches == null || branches.Contains(r.BranchId)), ct),
    };
}
