using FaizaDistribution.Application;
using FaizaDistribution.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Api;

// V11 (F-005): сверка нумерации ПКО/РКО кассы за год. Номера выдаются только при проведении (LedgerService,
// TransferService, FinanceLedger) под блокировкой строки кассы в Serializable-транзакции; уникальность
// дополнительно гарантирует индекс IX_Operations_CashboxId_DocumentNumber. Отчёт показывает пропуски, дубли
// и номера сверх счётчика с пояснением, а также черновики, которые номера не получают.
public static partial class ApiEndpoints
{
    static void MapNumbering(WebApplication app)
    {
        app.MapGet("/api/reports/document-numbering", [Authorize(Roles = Admin + "," + Accountant + "," + Manager + "," + Auditor)] async
            (long cashboxId, int? year, HttpContext ctx, CashDb db, ICashboxAccess access) =>
        {
            var ct = ctx.RequestAborted;
            var y = year ?? Local.Today.Year;
            if (y is < 2000 or > 9999) return Results.Problem("Укажите корректный год.", statusCode: 400);
            await access.Require(ctx.UserId(), cashboxId, ct);
            var box = await db.Cashboxes.AsNoTracking().Where(x => x.Id == cashboxId).Select(x => new { x.Id, x.Code, x.Name }).SingleOrDefaultAsync(ct);
            if (box is null) return Results.NotFound();
            var start = new DateOnly(y, 1, 1);
            var end = new DateOnly(y, 12, 31);
            // Согласованный снимок: счётчики и документы читаются в одной транзакции.
            await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, ct);
            var counters = await db.Sequences.AsNoTracking().Where(s => s.CashboxId == cashboxId && s.Year == y).ToDictionaryAsync(s => s.Type, s => (long)s.LastNumber, ct);
            var documents = await db.Operations.AsNoTracking()
                .Where(o => o.CashboxId == cashboxId && o.Status == "posted" && o.DocumentNumber != null && o.Date >= start && o.Date <= end)
                .Select(o => new { o.Type, Doc = new NumberedDocument(o.Id, o.DocumentNumber!, o.Date, o.IsReversal, o.ReversalId != null, o.TransferId) })
                .ToListAsync(ct);
            var unnumbered = await db.Operations.AsNoTracking()
                .Where(o => o.CashboxId == cashboxId && o.Status != "posted" && o.Date >= start && o.Date <= end)
                .GroupBy(o => new { o.Type, o.Status }).Select(g => new { g.Key.Type, g.Key.Status, Count = g.Count() }).ToListAsync(ct);
            await tx.CommitAsync(ct);
            var sequences = new[] { ("income", "ПКО"), ("expense", "РКО") }.Select(s =>
            {
                var report = DocumentNumberingRules.Reconcile(s.Item1, y, counters.GetValueOrDefault(s.Item1), documents.Where(d => d.Type == s.Item1).Select(d => d.Doc));
                return new
                {
                    type = s.Item1, kind = s.Item2, report.CounterLast, report.Issued, report.Gaps, report.Duplicates, report.BeyondCounter, report.Unparsed, report.Consistent, states = report.States,
                    anomalies = report.Anomalies.Select(a => new { a.Number, a.State, a.Explanation, a.DocumentIds, a.DocumentNumbers }),
                    // Черновики, документы на согласовании и отклонённые номер не получают — это не пропуск.
                    unnumbered = unnumbered.Where(u => u.Type == s.Item1).Select(u => new { u.Status, u.Count })
                };
            }).ToList();
            return Results.Ok(new { cashbox = box, year = y, consistent = sequences.All(s => s.Consistent), sequences });
        });
    }
}
