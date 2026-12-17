using FaizaDistribution.Application;
using FaizaDistribution.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Api;

public static partial class EnterpriseApi
{
    sealed record ApprovalItem(string Kind, long Id, string Number, DateOnly Date, decimal Amount, string Currency, string Status, string Description, string? Author, bool Mine);
    sealed record ProcessItem(string Kind, long Id, string Number, string Title, string Status, DateOnly? Deadline, bool Overdue, string ResponsibleRole, long BranchId);

    static void MapProcesses(WebApplication app)
    {
        // M06: one list over the existing approval flows. Decisions stay in their own endpoints and rules.
        app.MapGet("/api/approval-center", async (string? status, HttpContext ctx, CashDb db) =>
        {
            var (me, ct) = (ctx.UserId(), ctx.RequestAborted);
            var wanted = status is "approved" or "rejected" ? status : "pending";
            var branches = await PermissionAccess.Branches(ctx, db, "approvals.read");
            var currency = await db.Organizations.Select(x => x.Currency).FirstAsync(ct);
            string[] cashStates = wanted == "pending" ? ["pending_approval"] : wanted == "approved" ? ["approved", "posted"] : ["rejected"];

            // Cash users see only their own cashboxes, and only their own documents unless they review approvals.
            var allowed = await ctx.RequestServices.GetRequiredService<ICashboxAccess>().AllowedCashboxes(me, ct);
            var reviewer = ctx.User.SeesAllBranches() || ctx.User.IsInRole("accountant") || ctx.User.IsInRole("auditor");
            var cashQuery = from o in db.Operations.AsNoTracking()
                            join c in db.Cashboxes on o.CashboxId equals c.Id
                            where cashStates.Contains(o.Status) && o.RequiredApprovals > 0 && (ctx.User.SeesAllBranches() || allowed.Contains(o.CashboxId)) && (reviewer || o.CreatedBy == me) && (branches == null || branches.Contains(c.BranchId))
                            orderby o.Id descending
                            select new { o.Id, o.DocumentNumber, o.Date, o.Amount, Code = c.Currency.Code, o.Status, o.Description, o.CreatedBy };
            var transferQuery = from t in db.Transfers.AsNoTracking()
                                join c in db.Cashboxes on t.SourceCashboxId equals c.Id
                                where cashStates.Contains(t.Status) && t.RequiredApprovals > 0 && (ctx.User.SeesAllBranches() || allowed.Contains(t.SourceCashboxId) && allowed.Contains(t.TargetCashboxId)) && (reviewer || t.CreatedBy == me) && (branches == null || branches.Contains(c.BranchId))
                                orderby t.Id descending
                                select new { t.Id, t.Number, t.Date, t.Amount, Code = c.Currency.Code, t.Status, t.Description, t.CreatedBy };
            var paymentQuery = db.PaymentRequests.AsNoTracking()
                .Where(r => cashStates.Contains(r.Status) && r.RequiredApprovals > 0 && (branches == null || branches.Contains(r.BankAccount.BranchId)))
                .OrderByDescending(r => r.Id)
                .Select(r => new { r.Id, r.Number, r.Date, r.Amount, Code = r.BankAccount.Currency.Code, r.Status, r.Description, r.CreatedBy });

            var cash = await cashQuery.Take(100).ToListAsync(ct);
            var transfers = await transferQuery.Take(100).ToListAsync(ct);
            var payments = await paymentQuery.Take(100).ToListAsync(ct);
            var purchaseBranches = await PermissionAccess.Branches(ctx, db, "procurement.approve");
            var seesPurchases = await PermissionAccess.Can(ctx, db, "procurement.approve") || await PermissionAccess.Can(ctx, db, "procurement.read");
            var purchases = !seesPurchases ? [] : await db.PurchaseRequests.AsNoTracking()
                .Where(r => r.Status == wanted && (purchaseBranches == null || purchaseBranches.Contains(r.BranchId) || branches == null || branches.Contains(r.BranchId)))
                .OrderByDescending(r => r.Id).Take(100).ToListAsync(ct);

            var authors = cash.Select(x => x.CreatedBy).Concat(transfers.Select(x => x.CreatedBy)).Concat(payments.Select(x => x.CreatedBy))
                .Concat(purchases.Select(x => x.CreatedBy)).Distinct().ToArray();
            var names = await db.Users.AsNoTracking().Where(u => authors.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, ct);
            var items = cash.Select(x => new ApprovalItem("cash", x.Id, x.DocumentNumber ?? $"#{x.Id}", x.Date, x.Amount, x.Code, x.Status, x.Description, names.GetValueOrDefault(x.CreatedBy), x.CreatedBy == me))
                .Concat(transfers.Select(x => new ApprovalItem("transfer", x.Id, x.Number ?? $"#{x.Id}", x.Date, x.Amount, x.Code, x.Status, x.Description, names.GetValueOrDefault(x.CreatedBy), x.CreatedBy == me)))
                .Concat(payments.Select(x => new ApprovalItem("payment", x.Id, x.Number, x.Date, x.Amount, x.Code, x.Status, x.Description, names.GetValueOrDefault(x.CreatedBy), x.CreatedBy == me)))
                .Concat(purchases.Select(x => new ApprovalItem("purchase", x.Id, x.Number, DateOnly.FromDateTime(x.CreatedAt), x.Amount, currency, x.Status, x.Title, names.GetValueOrDefault(x.CreatedBy), x.CreatedBy == me)))
                .OrderByDescending(x => x.Date).ToList();
            return Results.Ok(new { status = wanted, items });
        }).RequirePermission("approvals.read");

        // M10: documents that wait for the next step, with the role responsible for it.
        app.MapGet("/api/processes", async (HttpContext ctx, CashDb db) =>
        {
            var ct = ctx.RequestAborted;
            var branches = await PermissionAccess.Branches(ctx, db, "processes.read");
            var today = Local.Today;

            var sales = await db.SalesOrders.AsNoTracking()
                .Where(o => (o.Status == "confirmed" || o.Status == "reserved" || o.Status == "partially_shipped" || o.Status == "shipped") && (branches == null || branches.Contains(o.Warehouse.BranchId)))
                .OrderBy(o => o.DeliveryDate).Take(200)
                .Select(o => new { o.Id, o.Number, Title = o.Customer.Name, o.Status, o.DeliveryDate, o.Warehouse.BranchId }).ToListAsync(ct);
            var supplies = await db.PurchaseOrders.AsNoTracking()
                .Where(o => (o.Status == "ordered" || o.Status == "partial") && (branches == null || branches.Contains(o.Warehouse.BranchId)))
                .OrderBy(o => o.ExpectedDate).Take(200)
                .Select(o => new { o.Id, o.Number, Title = o.Supplier.Name, o.Status, o.ExpectedDate, o.Warehouse.BranchId }).ToListAsync(ct);
            var trips = await db.DeliveryTrips.AsNoTracking()
                .Where(t => (t.Status == "planned" || t.Status == "loading" || t.Status == "in_progress") && (branches == null || branches.Contains(t.BranchId)))
                .OrderBy(t => t.Date).Take(200)
                .Select(t => new { t.Id, t.Number, Title = t.Driver.FullName, t.Status, t.Date, t.BranchId }).ToListAsync(ct);
            var requests = await db.PurchaseRequests.AsNoTracking()
                .Where(r => r.Status == "pending" && (branches == null || branches.Contains(r.BranchId)))
                .OrderBy(r => r.NeededBy).Take(200).ToListAsync(ct);

            var items = sales.Select(o => new ProcessItem("sales_order", o.Id, o.Number, o.Title, o.Status, o.DeliveryDate, o.DeliveryDate < today, o.Status == "shipped" ? "driver" : "storekeeper", o.BranchId))
                .Concat(supplies.Select(o => new ProcessItem("purchase_order", o.Id, o.Number, o.Title, o.Status, o.ExpectedDate, o.ExpectedDate < today, "storekeeper", o.BranchId)))
                .Concat(trips.Select(t => new ProcessItem("trip", t.Id, t.Number, t.Title, t.Status, t.Date, t.Date < today, t.Status == "in_progress" ? "driver" : "logistician", t.BranchId)))
                .Concat(requests.Select(r => new ProcessItem("purchase_request", r.Id, r.Number, r.Title, r.Status, r.NeededBy, r.NeededBy < today, "manager", r.BranchId)))
                .OrderByDescending(x => x.Overdue).ThenBy(x => x.Deadline ?? DateOnly.MaxValue).ToList();
            return Results.Ok(new { exceptions = items.Count(x => x.Overdue), items });
        }).RequirePermission("processes.read");
    }
}
