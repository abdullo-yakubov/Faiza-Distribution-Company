using FaizaDistribution.Application;
using FaizaDistribution.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Api;

// Интеграционный API v1 (1С и другие системы). Аутентификация — тот же JWT служебной учётной записи с ролью бухгалтера
// (или администратора для справочников). Идемпотентность — по (system, entityType, externalId): повтор с теми же данными
// возвращает тот же объект, с другими — 409 integration_conflict; каждая попытка фиксируется в журнале обмена.
public static partial class ApiEndpoints
{
    const string IntegrationVersion = "1.1";

    /// <summary>Отказ сервиса в виде problem+json: code и entityId — только там, где их отдавал контракт.</summary>
    static IResult IntegrationProblem(IntegrationError error)
    {
        var extensions = new Dictionary<string, object?>();
        if (error.Code.Length > 0) extensions["code"] = error.Code;
        if (error.HasEntity) extensions["entityId"] = error.EntityId;
        return Results.Problem(error.Message, statusCode: error.Status, extensions: extensions);
    }

    static IResult IntegrationCreated(IntegrationResult<IntegrationApplied> result) => result switch
    {
        { Error: { } error } => IntegrationProblem(error),
        { Value: { Replayed: true } value } => Results.Ok(value),
        _ => Results.Created($"/api/integration/v1/exchanges/{result.Value!.ExchangeId}", result.Value),
    };

    static void MapIntegration(WebApplication app)
    {
        // F-013: служебный клиент (Authorization: Integration <clientId>.<secret>) проходит IntegrationClientFilter —
        // область доступа, своя система, индивидуальный лимит и журнал обращений. JWT сотрудника работает как прежде.
        var g = app.MapGroup("/api/integration/v1").RequireRateLimiting(RateLimitPolicies.Integration).AddEndpointFilter<IntegrationClientFilter>();
        MapIntegrationClients(app);

        g.MapGet("/contract", [Authorize(Roles = FinanceWriters + "," + Auditor)] () => Results.Ok(new
        {
            version = IntegrationVersion,
            apiVersion = "1.2",
            authentication = "Authorization: Integration <clientId>.<secret> — служебный клиент с областями доступа (выпускает администратор, секрет показывается один раз, ротация с двумя действующими секретами); для совместимости принимается Bearer JWT сотрудника с ролью accountant",
            scopes = IntegrationScopes.All,
            idempotency = "(system, entityType, externalId): повтор с теми же данными — 200 и тот же entityId; с другими — 409 integration_conflict",
            money = "Суммы — строки с двумя знаками (\"100.10\"), валюта организации TJS, даты — yyyy-MM-dd по Asia/Dushanbe",
            cursor = "GET /events?after=<cursor>: сохраняйте значение cursor из ответа и передавайте его в следующем запросе; события упорядочены по Sequence публикации, сторно — отдельное событие payment.reversed",
            deprecated = new[] { "GET /payments (курсор по Id документа может пропустить поздно проведённый черновик; используйте /events)" },
            endpoints = new[]
            {
                "POST /counterparties", "POST /settlements", "GET /events?after=&limit=", "GET /payments?since=&from=&limit=", "GET /exchanges",
                "PUT /counterparties/{externalId}", "GET /events/{eventId}", "POST /events/{eventId}/acknowledgement",
            }
        }));

        g.MapPost("/counterparties", [Authorize(Roles = FinanceWriters)] async (IntegrationCounterpartyInput x, HttpContext ctx, IIntegrationService integration) =>
            IntegrationCreated(await integration.CreateCounterparty(x, ctx.UserId(), ctx.RequestAborted)));

        // externalId берётся из неразобранного адреса: параметр маршрута не различает «%2F» и «%252F».
        g.MapPut("/counterparties/{externalId}", [Authorize(Roles = FinanceWriters)] async (string externalId, IntegrationCounterpartyUpdateInput x, HttpContext ctx, IIntegrationService integration) =>
        {
            if (!IntegrationRules.TryExternalIdFromTarget(ctx.Features.Get<IHttpRequestFeature>()?.RawTarget, out var id))
                return Results.Problem("Проверьте адрес запроса: PUT /counterparties/{externalId}, идентификатор кодируется как часть URL.", statusCode: 400);
            var result = await integration.UpdateCounterparty(id, x, ctx.UserId(), ctx.RequestAborted);
            return result.Error is { } error ? IntegrationProblem(error) : Results.Ok(result.Value);
        });

        g.MapPost("/settlements", [Authorize(Roles = FinanceWriters)] async (IntegrationSettlementInput x, HttpContext ctx, CashDb db, IIntegrationService integration, ICashboxAccess access) =>
            IntegrationCreated(await integration.CreateSettlement(x, ctx.UserId(), async branchId =>
            {
                if (branchId.HasValue || await BranchScope.Allowed(ctx, db, access) is not null) await RequireBranch(branchId, ctx, db, access);
            }, ctx.RequestAborted)));

        // Устаревшая выгрузка (v1.0): курсор по Id документа. Черновик с меньшим Id, проведённый позже, сюда не попадёт —
        // поведение сохранено для совместимости старых клиентов, новые клиенты используют GET /events (заголовки Deprecation/Link).
        g.MapGet("/payments", [Authorize(Roles = FinanceWriters + "," + Auditor)] async (long? since, DateOnly? from, int? limit, HttpContext ctx, IIntegrationService integration) =>
        {
            var page = await integration.Payments(ctx.UserId(), since, from, limit, ctx.RequestAborted);
            ctx.Response.Headers["Deprecation"] = "true";
            ctx.Response.Headers.Link = "</api/integration/v1/events>; rel=\"successor-version\"";
            return Results.Ok(new { version = IntegrationVersion, items = page.Items, next = page.Next });
        });

        // D-102: журнал событий проведения (transactional outbox). Курсор — глобальный Sequence публикации: документ,
        // проведённый позже, получает больший номер независимо от своего Id, поэтому клиент ничего не пропускает.
        // Повторный запрос с тем же after безопасен; сторно — отдельное событие payment.reversed.
        g.MapGet("/events", [Authorize(Roles = FinanceWriters + "," + Auditor)] async (long? after, int? limit, string? system, HttpContext ctx, IIntegrationService integration) =>
        {
            if (after is < 0) return Results.Problem("Курсор after не может быть отрицательным.", statusCode: 400);
            var page = await integration.Events(ctx.UserId(), ctx.User.IntegrationSystem() ?? system, after, limit, ctx.RequestAborted);
            return Results.Ok(new { version = IntegrationVersion, items = page.Items, cursor = page.Cursor, hasMore = page.HasMore });
        });

        g.MapGet("/events/{eventId:guid}", [Authorize(Roles = FinanceWriters + "," + Auditor)] async (Guid eventId, string? system, HttpContext ctx, IIntegrationService integration) =>
        {
            var result = await integration.Event(ctx.UserId(), ctx.User.IntegrationSystem() ?? system, eventId, ctx.RequestAborted);
            return result.Error is { } error ? IntegrationProblem(error) : Results.Ok(result.Value);
        });

        g.MapPost("/events/{eventId:guid}/acknowledgement", [Authorize(Roles = FinanceWriters)] async (Guid eventId, IntegrationAcknowledgementInput x, HttpContext ctx, IIntegrationService integration) =>
        {
            var result = await integration.Acknowledge(eventId, x, ctx.UserId(), ctx.RequestAborted);
            return result.Error is { } error ? IntegrationProblem(error) : Results.Ok(result.Value);
        });

        // D-103: журнал обмена ограничен областью доступа. Контрагенты — глобальный справочник (D-018), задолженности —
        // только видимых филиалов (и общие для организации); записи других типов видит лишь администратор.
        g.MapGet("/exchanges", [Authorize(Roles = FinanceWriters + "," + Auditor)] async (string? system, CashDb db, HttpContext ctx, ICashboxAccess access, int page = 1, int pageSize = 50) =>
        {
            // Служебный клиент видит журнал только своей системы (чужая система отклоняется фильтром).
            system ??= ctx.User.IntegrationSystem();
            var branches = await BranchScope.Allowed(ctx, db, access);
            var query = db.IntegrationExchanges.AsNoTracking().Where(e => system == null || e.System == system);
            if (branches is not null)
            {
                var settlements = db.Settlements.Visible(branches).Select(s => (long?)s.Id);
                query = query.Where(e => e.EntityType == "counterparty" || e.EntityType == "settlement" && settlements.Contains(e.EntityId));
            }
            return await Paged(query.OrderByDescending(e => e.Id), page, pageSize,
                e => new { e.Id, e.System, e.EntityType, e.ExternalId, e.EntityId, e.Status, e.Error, e.Attempts, e.CreatedAt, e.UpdatedAt });
        });
    }
}
