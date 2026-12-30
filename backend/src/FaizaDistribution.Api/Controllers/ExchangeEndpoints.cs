using FaizaDistribution.Application;
using FaizaDistribution.Domain;
using Microsoft.AspNetCore.Authorization;
using static FaizaDistribution.Application.Texts;

namespace FaizaDistribution.Api;

// Экран «Обмен с 1С»: сводка, документы и выгрузка для сотрудников. Только чтение, только доступные кассы.
public static partial class ApiEndpoints
{
    static void MapExchange(WebApplication app)
    {
        var g = app.MapGroup("/api/exchange");

        g.MapGet("/summary", [Authorize(Roles = FinanceWriters)] async (string? system, DateOnly? day, long? cashboxId, HttpContext ctx, IExchangeOverviewService exchange) =>
            Results.Ok(await exchange.Summary(ctx.UserId(), new(system, day, cashboxId), ctx.RequestAborted)));

        g.MapGet("/documents", [Authorize(Roles = FinanceWriters)] async (string? system, DateOnly? day, long? cashboxId, string? status, int? page, int? pageSize, HttpContext ctx, IExchangeOverviewService exchange) =>
            Results.Ok(await exchange.Documents(ctx.UserId(), new(system, day, cashboxId), status, page, pageSize, ctx.RequestAborted)));

        g.MapGet("/documents.csv", [Authorize(Roles = FinanceWriters)] async (string? system, DateOnly? day, long? cashboxId, string? status, HttpContext ctx, IExchangeOverviewService exchange) =>
        {
            var rows = await exchange.Export(ctx.UserId(), new(system, day, cashboxId), status, MaxFinanceExportRows, ctx.RequestAborted);
            return Csv.File("faiza-1c.csv",
                [T("Документ"), T("Дата"), T("Операция"), T("Касса"), T("Контрагент"), T("Сумма"), T("Ответ 1С"), T("Номер в 1С"), T("Причина отказа"), T("Получен ответ"), T("Событие")],
                rows.Select(x => new object?[]
                {
                    x.DocumentNumber, x.Date, T(x.Type == "income" ? "Приход" : "Расход"), x.CashboxName, x.CounterpartyName, x.Amount,
                    T(x.Status switch { "accepted" => "Принят", "rejected" => "Отклонён", _ => "Ждёт 1С" }),
                    x.ExternalNumber, x.Error,
                    x.AcknowledgedAt is { } at ? DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeBySystemTimeZoneId(DateTime.SpecifyKind(at, DateTimeKind.Utc), BusinessClock.TimeZoneId)) : null,
                    x.EventType == "payment.reversed" ? T("Сторно") : T("Проведение"),
                }));
        });
    }
}
