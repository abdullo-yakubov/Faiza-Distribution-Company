using FaizaDistribution.Domain;
using FaizaDistribution.Application;
using FaizaDistribution.Infrastructure;
using FaizaDistribution.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace FaizaDistribution.Api;

public static partial class ApiEndpoints
{
private const string DebtReaders = Admin + "," + Accountant + "," + Manager + "," + Auditor, DebtWriters = Admin + "," + Accountant + "," + Manager;

internal static System.Linq.Expressions.Expression<Func<Settlement, object>> SettlementRow(DateOnly date) => x => new
{
    x.Id, x.CounterpartyId, counterparty = x.CounterpartyNameSnapshot ?? x.Counterparty.Name, x.Direction, x.BasisType, x.BasisReference, x.TotalAmount, x.PaidAmount,
    remaining = x.TotalAmount - x.PaidAmount, x.Status, x.DueDate, overdue = (x.Status == "open" || x.Status == "partially_paid") && x.DueDate < date,
    x.BranchId, branch = x.Branch == null ? null : x.Branch.Name, x.ResponsibleId, responsible = x.Responsible == null ? null : x.Responsible.FullName, x.CancelReason
};
static object SettlementView(Settlement x) => new { x.Id, x.CounterpartyId, x.Direction, x.BasisType, x.BasisReference, x.TotalAmount, x.PaidAmount, remaining = x.TotalAmount - x.PaidAmount, x.Status, x.DueDate, x.BranchId, x.ResponsibleId };
static string CancelReason(CancelInput x) => x.Reason?.Trim() is { Length: >= 3 and <= 500 } reason && !reason.Contains('\0') ? reason : throw new BusinessException("Укажите причину отмены (от 3 до 500 символов).", 400);
static async Task<Settlement?> LockSettlement(CashDb db, long id, HttpContext ctx, ICashboxAccess access)
{
    var branches = await BranchScope.Allowed(ctx, db, access);
    var row = await db.Settlements.FromSqlInterpolated($"SELECT * FROM \"Settlements\" WHERE \"Id\"={id} FOR UPDATE").SingleOrDefaultAsync(ctx.RequestAborted);
    return row is null || branches is not null && row.BranchId is { } branch && !branches.Contains(branch) ? null : row;
}
/// <summary>Видимые филиалы вычисляются лениво — в той же точке, где раньше их читал endpoint.</summary>
static BranchScopeProvider BranchScopeFor(HttpContext ctx, CashDb db, ICashboxAccess access) => _ => BranchScope.Allowed(ctx, db, access);

static void MapSettlement(WebApplication app, IConfiguration configuration)
{
app.MapGet("/api/settlements", [Authorize(Roles = DebtReaders)] async ([AsParameters] SettlementFilter f, HttpContext ctx, CashDb db, ICashboxAccess access) =>
{
    var date = f.Date();
    return Results.Ok(await f.Apply(db.Settlements, await BranchScope.Allowed(ctx, db, access))
        .OrderBy(x => x.DueDate).ThenByDescending(x => x.CreatedAt).Take(500).Select(SettlementRow(date)).ToListAsync(ctx.RequestAborted));
});
// F-024: создание, ответственный, отмена и погашение — в IDebtDocumentService; endpoint отвечает только за HTTP.
app.MapPost("/api/settlements", [Authorize(Roles = DebtWriters)] async (SettlementInput x, CashDb db, HttpContext ctx, ICashboxAccess access, IDebtDocumentService debts) =>
{
    var result = await debts.Create(x, ctx.UserId(), BranchScopeFor(ctx, db, access), ctx.RequestAborted);
    return result.Replayed ? Results.Ok(SettlementView(result.Value)) : Results.Created($"/api/settlements/{result.Value.Id}", SettlementView(result.Value));
});
app.MapPut("/api/settlements/{id:long}/responsible", [Authorize(Roles = DebtWriters)] async (long id, ResponsibleInput x, HttpContext ctx, CashDb db, ICashboxAccess access, IDebtDocumentService debts) =>
    await debts.ChangeResponsible(id, x.ResponsibleId, ctx.UserId(), BranchScopeFor(ctx, db, access), ctx.RequestAborted) is null ? Results.NotFound() : Results.NoContent());
app.MapPost("/api/settlements/{id:long}/cancel", [Authorize(Roles = Admin + "," + Accountant)] async (long id, CancelInput x, HttpContext ctx, CashDb db, ICashboxAccess access, IDebtDocumentService debts) =>
{
    var reason = CancelReason(x);
    return await debts.Cancel(id, reason, ctx.UserId(), BranchScopeFor(ctx, db, access), ctx.RequestAborted) is null ? Results.NotFound() : Results.NoContent();
});
app.MapGet("/api/settlements/{id:long}/history", [Authorize(Roles = DebtReaders)] async (long id, CashDb db, HttpContext ctx, ICashboxAccess access) =>
{
    var branches = await BranchScope.Allowed(ctx, db, access);
    if (!await db.Settlements.Visible(branches).AnyAsync(x => x.Id == id, ctx.RequestAborted)) return Results.NotFound();
    var allowed = await access.AllowedCashboxes(ctx.UserId(), ctx.RequestAborted);
    var accounts = await (await VisibleAccounts(ctx, db, access)).Select(a => a.Id).ToListAsync(ctx.RequestAborted);
    // V10: платёж — кассовый документ доступной кассы или банковская строка видимого счёта.
    return Results.Ok(await db.PaymentAllocations.AsNoTracking().Where(x => x.SettlementId == id && (x.OperationId != null && allowed.Contains(x.Operation!.CashboxId) || x.BankTransactionId != null && accounts.Contains(x.BankTransaction!.BankAccountId))).OrderBy(x => x.CreatedAt)
        .Select(x => new { x.Id, x.SettlementId, x.OperationId, x.BankTransactionId, x.Amount, x.CreatedAt, operationType = x.Operation != null ? x.Operation.Type : x.BankTransaction!.Type, cashboxId = x.Operation != null ? (long?)x.Operation.CashboxId : null, bankAccountId = x.BankTransaction != null ? (long?)x.BankTransaction.BankAccountId : null, documentNumber = x.Operation != null ? x.Operation.DocumentNumber : x.BankTransaction!.Number }).ToListAsync(ctx.RequestAborted));
});

app.MapPost("/api/settlements/{id:long}/allocate", [Authorize(Roles = Admin + "," + Accountant + ",manager")] async (long id, PaymentAllocationInput x, HttpContext ctx, CashDb db, ICashboxAccess access, IDebtDocumentService debts) =>
{
    if(!Money.IsValid(x.Amount))return Results.BadRequest();
    var settlement = await debts.Allocate(id, x, ctx.UserId(), BranchScopeFor(ctx, db, access), ctx.RequestAborted);
    return settlement is null ? Results.NotFound() : Results.Ok(new{settlement.Id,settlement.TotalAmount,settlement.PaidAmount,remaining=settlement.TotalAmount-settlement.PaidAmount,settlement.Status});
});
}
}
