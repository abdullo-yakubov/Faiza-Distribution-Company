using FaizaDistribution.Application;
using FaizaDistribution.Domain;
using FaizaDistribution.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Api;

public static partial class ApiEndpoints
{
    static void MapFinancialPeriods(WebApplication app)
    {
        app.MapGet("/api/financial-periods", [Authorize(Roles = Admin + "," + Accountant + "," + Manager)] async
            (HttpContext ctx, CashDb db, ICashboxAccess access, long? branchId) =>
        {
            // Без фильтра список ограничивается доступными филиалами ниже; явный чужой филиал — 403.
            if (branchId.HasValue) await RequireBranch(branchId, ctx, db, access);
            var branches = await BranchScope.Allowed(ctx, db, access);
            var query = db.FinancialPeriods.AsNoTracking().Where(x =>
                (!branchId.HasValue || x.BranchId == branchId || x.BranchId == null) &&
                (branches == null || x.BranchId == null || branches.Contains(x.BranchId.Value)));
            return Results.Ok(await query.OrderByDescending(x => x.EndDate).Take(200).ToListAsync(ctx.RequestAborted));
        });

        app.MapPost("/api/financial-periods/close", [Authorize(Roles = Admin + ",chief_accountant")] async
            (FinancialPeriodCloseInput x, HttpContext ctx, CashDb db, ICashboxAccess access, Audit audit) =>
        {
            var ct = ctx.RequestAborted;
            var note = x.Note?.Trim();
            if (x.Kind is not ("day" or "month" or "custom") || x.EndDate < x.StartDate ||
                x.StartDate.Year < 2000 || note?.Length > 500 || note?.Contains('\0') == true)
                throw new BusinessException("Проверьте область, даты и пояснение периода.", 400);
            await RequireBranch(x.BranchId, ctx, db, access);
            await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);

            var overlap = await db.FinancialPeriods.AnyAsync(p =>
                p.Status == "closed" &&
                p.BranchId == x.BranchId &&
                p.StartDate <= x.EndDate && p.EndDate >= x.StartDate, ct);
            if (overlap) throw new BusinessException("Финансовый период пересекается с уже закрытым периодом.", 409);

            var period = new FinancialPeriod
            {
                BranchId = x.BranchId,
                Kind = x.Kind,
                StartDate = x.StartDate,
                EndDate = x.EndDate,
                Status = "closed",
                ClosedBy = ctx.UserId(),
                ClosedAt = DateTime.UtcNow,
                ClosingNote = note
            };
            db.FinancialPeriods.Add(period);
            await db.SaveChangesAsync(ct);
            await audit.Add(ctx.UserId(), "financial_period_closed", "financial_period", period.Id,
                new { period.BranchId, period.Kind, period.StartDate, period.EndDate, period.ClosingNote },
                new AuditScope(BranchId: period.BranchId, Reason: period.ClosingNote));
            await tx.CommitAsync(ct);
            return Results.Created($"/api/financial-periods/{period.Id}", period);
        });

        app.MapPost("/api/financial-periods/{id:long}/reopen", [Authorize(Roles = Admin + ",chief_accountant")] async
            (long id, FinancialPeriodReopenInput x, HttpContext ctx, CashDb db, ICashboxAccess access, Audit audit) =>
        {
            var ct = ctx.RequestAborted;
            var reason = x.Reason?.Trim();
            if (string.IsNullOrWhiteSpace(reason) || reason.Length > 500 || reason.Contains('\0'))
                throw new BusinessException("Укажите обоснование повторного открытия периода.", 400);
            await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
            var period = await db.FinancialPeriods.SingleOrDefaultAsync(p => p.Id == id, ct);
            if (period is null) return Results.NotFound();
            await RequireBranch(period.BranchId, ctx, db, access);
            if (period.Status != "closed") throw new BusinessException("Период уже открыт или не находится в закрытом состоянии.", 409);
            if (period.ClosedBy == ctx.UserId()) throw new BusinessException("Повторное открытие периода не может выполнить сотрудник, закрывший период.", 403);

            period.Status = "reopened";
            period.ReopenedBy = ctx.UserId();
            period.ReopenedAt = DateTime.UtcNow;
            period.ReopenReason = reason;
            await db.SaveChangesAsync(ct);
            await audit.Add(ctx.UserId(), "financial_period_reopened", "financial_period", period.Id,
                new { period.BranchId, period.StartDate, period.EndDate, reason },
                new AuditScope(BranchId: period.BranchId, Reason: reason));
            await tx.CommitAsync(ct);
            return Results.Ok(period);
        });
    }
}
