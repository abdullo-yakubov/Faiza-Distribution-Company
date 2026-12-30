using FaizaDistribution.Application;
using FaizaDistribution.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Api;

/// <summary>
/// Сверка бумажного кассового ордера с учётом. Только чтение; доступ и ответы на чужой или отсутствующий
/// документ те же, что у карточки операции, чтобы существование документа не раскрывалось.
/// </summary>
public static class VerificationEndpoints
{
    public static void MapVerification(this WebApplication app)
    {
        app.MapGet("/api/operations/{id:long}/verification", [Authorize] async (long id, HttpContext ctx, CashDb db, ICashboxAccess access) =>
        {
            var row = await db.Operations.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, ctx.RequestAborted);
            if (row is null) return Results.NotFound();
            await access.Require(ctx.UserId(), row.CashboxId, ctx.RequestAborted);
            var box = await db.Cashboxes.AsNoTracking().Where(x => x.Id == row.CashboxId)
                .Select(x => new { x.Code, x.Name }).SingleAsync(ctx.RequestAborted);
            var reversedByNumber = row.ReversalId is { } reversalId
                ? await db.Operations.AsNoTracking().Where(x => x.Id == reversalId).Select(x => x.DocumentNumber).SingleOrDefaultAsync(ctx.RequestAborted)
                : null;
            return Results.Ok(new
            {
                row.Id, row.DocumentNumber, row.Date, row.Type, row.Amount, row.Status,
                // Снимки реквизитов на момент проведения совпадают с тем, что напечатано на ордере.
                cashbox = new { code = row.CashboxCodeSnapshot ?? box.Code, name = row.CashboxNameSnapshot ?? box.Name },
                row.IsReversal, reversedByNumber, row.PostedAt
            });
        });
    }
}
