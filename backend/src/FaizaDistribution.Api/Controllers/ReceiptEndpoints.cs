using FaizaDistribution.Application;
using FaizaDistribution.Domain;
using FaizaDistribution.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Api;

// Путь денег торгового представителя: collected -> handed_over -> accepted.
// При приёме создаётся и проводится приходный документ, поэтому остаток кассы всегда учитывает принятые деньги.
// F-024: бизнес-логика — в IRepresentativeReceiptService; здесь только HTTP-контракт.
public static partial class ApiEndpoints
{
    static void MapReceipt(WebApplication app, IConfiguration configuration)
    {
        app.MapGet("/api/representative-receipts", [Authorize] async (CashDb db, Guid? representativeId, string? status, HttpContext ctx, ICashboxAccess access) =>
        {
            var allowed = await access.AllowedCashboxes(ctx.UserId(), ctx.RequestAborted);
            var rows = await (
                from receipt in db.RepresentativeReceipts.AsNoTracking()
                join person in db.Users on receipt.RepresentativeId equals person.Id
                join operation in db.Operations on receipt.OperationId equals (long?)operation.Id into documents
                from document in documents.DefaultIfEmpty()
                where allowed.Contains(receipt.CashboxId)
                    && (!representativeId.HasValue || receipt.RepresentativeId == representativeId)
                    && (status == null || receipt.Status == status)
                orderby receipt.CreatedAt descending
                select new
                {
                    receipt.Id, receipt.RepresentativeId, representative = person.FullName, receipt.CounterpartyId,
                    counterparty = receipt.Counterparty.Name, receipt.BasisType, receipt.BasisReference, receipt.Amount,
                    receipt.CashboxId, receipt.Status, receipt.CreatedAt, receipt.HandedOverAt, receipt.AcceptedBy, receipt.CancelReason,
                    receipt.AcceptedAt, receipt.OperationId, documentNumber = document == null ? null : document.DocumentNumber
                }).Take(200).ToListAsync(ctx.RequestAborted);
            return Results.Ok(rows);
        });

        app.MapPost("/api/representative-receipts", [Authorize(Roles = Admin + "," + Accountant + "," + Manager)] async (RepresentativeReceiptInput x, HttpContext ctx, IRepresentativeReceiptService receipts) =>
        {
            var result = await receipts.Create(x, ctx.UserId(), ctx.RequestAborted);
            return result.Replayed ? Results.Ok(ReceiptView(result.Value)) : Results.Created($"/api/representative-receipts/{result.Value.Id}", ReceiptView(result.Value));
        });

        app.MapPost("/api/representative-receipts/{id:long}/handover", [Authorize(Roles = Admin + "," + Accountant + "," + Manager)] async (long id, HttpContext ctx, IRepresentativeReceiptService receipts) =>
            ReceiptResult(await receipts.HandOver(id, ctx.UserId(), ctx.RequestAborted)));

        app.MapPost("/api/representative-receipts/{id:long}/accept", [Authorize(Roles = Admin + "," + Accountant + ",cashier")] async (long id, HttpContext ctx, IRepresentativeReceiptService receipts) =>
            ReceiptResult(await receipts.Accept(id, ctx.UserId(), ctx.RequestAborted)));

        app.MapPost("/api/representative-receipts/{id:long}/cancel", [Authorize(Roles = Admin + "," + Accountant)] async (long id, CancelInput x, HttpContext ctx, IRepresentativeReceiptService receipts) =>
        {
            var reason = CancelReason(x);
            return ReceiptResult(await receipts.Cancel(id, reason, ctx.UserId(), ctx.RequestAborted));
        });
    }

    private static IResult ReceiptResult(RepresentativeReceipt? receipt) => receipt is null ? Results.NotFound() : Results.Ok(ReceiptView(receipt));

    // Ключ запроса не возвращается: его знает только отправитель.
    private static object ReceiptView(RepresentativeReceipt x) => new { x.Id, x.RepresentativeId, x.CounterpartyId, x.BasisType, x.BasisReference, x.Amount, x.CashboxId, x.Status, x.CreatedAt, x.HandedOverAt, x.AcceptedAt, x.OperationId, x.CancelReason };
}
