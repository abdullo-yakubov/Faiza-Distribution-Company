using System.Text.RegularExpressions;
using FaizaDistribution.Application;
using FaizaDistribution.Domain;
using FaizaDistribution.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Api;

// F-013 / D-V11-009: администрирование служебных клиентов Integration API. Секрет возвращается только в ответе
// на создание или ротацию (Cache-Control: no-store) и нигде не хранится открытым; журнал не содержит секретов.
public static partial class ApiEndpoints
{
    static object ClientView(IntegrationClient x, User? user, DateTime now) => new
    {
        x.Id, x.ClientId, x.Name, x.System, x.Scopes, x.SecretHint, x.SecretIssuedAt, x.RateLimitPerMinute, x.Active,
        x.CreatedAt, x.LastUsedAt, x.DeactivatedAt,
        rotationPending = IntegrationCredentials.RotationPending(x, now),
        previousSecretExpiresAt = IntegrationCredentials.RotationPending(x, now) ? x.PreviousSecretExpiresAt : null,
        serviceUser = user is null ? null : new { user.Id, user.Login, user.FullName, user.Active },
    };

    static IResult WithSecret(HttpContext ctx, int status, object client, string secret)
    {
        ctx.Response.Headers.CacheControl = "no-store";
        ctx.Response.Headers.Pragma = "no-cache";
        var body = new { client, secret, credentials = "Authorization: Integration <clientId>.<secret>" };
        return status == 201 ? Results.Json(body, statusCode: 201) : Results.Ok(body);
    }

    static async Task<IntegrationClient> LoadClient(CashDb db, long id, CancellationToken ct) =>
        await db.IntegrationClients.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new BusinessException("Интеграционный клиент не найден.", 404);

    static void MapIntegrationClients(WebApplication app)
    {
        var g = app.MapGroup("/api/integration-clients").RequireAuthorization(new AuthorizeAttribute { Roles = "superadmin" });
        // Лимит — только на выпуск секретов: список и отзыв клиента не должны блокироваться при работе или инциденте.

        g.MapGet("", async (CashDb db, HttpContext ctx) =>
        {
            var now = DateTime.UtcNow;
            var rows = await db.IntegrationClients.AsNoTracking().OrderBy(x => x.Id).ToListAsync(ctx.RequestAborted);
            var ids = rows.Select(x => x.ServiceUserId).Distinct().ToList();
            var users = await db.Users.AsNoTracking().Where(u => ids.Contains(u.Id)).ToDictionaryAsync(u => u.Id, ctx.RequestAborted);
            return Results.Ok(new { scopes = IntegrationScopes.All, items = rows.Select(x => ClientView(x, users.GetValueOrDefault(x.ServiceUserId), now)) });
        });

        g.MapPost("", async (IntegrationClientInput x, HttpContext ctx, CashDb db, Audit audit) =>
        {
            var name = x.Name?.Trim();
            if (string.IsNullOrEmpty(name) || name.Length > 100 || name.Contains('\0')) return Results.Problem("Укажите название клиента (до 100 символов).", statusCode: 400);
            var system = x.System?.Trim().ToLowerInvariant();
            if (system is null || !Regex.IsMatch(system, "^[a-z0-9_-]{1,30}$")) return Results.Problem("Код системы — латиница, цифры, «-», «_» (до 30 символов).", statusCode: 400);
            var scopes = IntegrationScopes.Normalize(x.Scopes);
            if (scopes is null) return Results.Problem("Выберите области доступа клиента из допустимого списка.", statusCode: 400);
            var limit = x.RateLimitPerMinute ?? 60;
            if (limit is < 1 or > 1000) return Results.Problem("Лимит запросов — от 1 до 1000 в минуту.", statusCode: 400);
            var me = ctx.UserId();
            // Служебная учётная запись — отдельный действующий сотрудник, не сам администратор (разделение обязанностей).
            if (x.ServiceUserId is not { } serviceId || serviceId == me) return Results.Problem("Выберите отдельную служебную учётную запись сотрудника.", statusCode: 400);
            var service = await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == serviceId, ctx.RequestAborted);
            if (service is null || !service.Active) return Results.Problem("Служебная учётная запись не найдена или отключена.", statusCode: 400);

            var now = DateTime.UtcNow;
            var secret = IntegrationCredentials.NewSecret();
            var client = new IntegrationClient { ClientId = IntegrationCredentials.NewClientId(), Name = name, System = system, ServiceUserId = serviceId, Scopes = scopes, RateLimitPerMinute = limit, CreatedBy = me, CreatedAt = now };
            IntegrationCredentials.Issue(client, secret, now);
            db.IntegrationClients.Add(client);
            await db.SaveChangesAsync(ctx.RequestAborted);
            await audit.Add(me, "integration_client_created", "integration_client", client.Id, new { client.ClientId, client.System, client.Scopes, serviceUserId = serviceId, limit });
            return WithSecret(ctx, 201, ClientView(client, service, now), secret);
        }).RequireRateLimiting(RateLimitPolicies.Credentials);

        g.MapPost("/{id:long}/rotate", async (long id, IntegrationClientRotateInput? x, HttpContext ctx, CashDb db, Audit audit) =>
        {
            var hours = x?.WindowHours ?? (int)IntegrationCredentials.DefaultRotationWindow.TotalHours;
            if (hours < 1 || hours > IntegrationCredentials.MaxRotationWindow.TotalHours) return Results.Problem("Окно ротации — от 1 до 168 часов.", statusCode: 400);
            var client = await LoadClient(db, id, ctx.RequestAborted);
            var now = DateTime.UtcNow;
            if (!client.Active) return Results.Problem("Интеграционный клиент отключён.", statusCode: 409, extensions: new Dictionary<string, object?> { ["code"] = "integration_client_inactive" });
            if (IntegrationCredentials.RotationPending(client, now))
                return Results.Problem("Ротация уже выполняется: завершите её, прежде чем выпускать новый секрет.", statusCode: 409, extensions: new Dictionary<string, object?> { ["code"] = "integration_rotation_pending" });
            var secret = IntegrationCredentials.Rotate(client, now, TimeSpan.FromHours(hours));
            await db.SaveChangesAsync(ctx.RequestAborted);
            await audit.Add(ctx.UserId(), "integration_client_rotated", "integration_client", client.Id, new { client.ClientId, windowHours = hours, client.PreviousSecretExpiresAt });
            var user = await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == client.ServiceUserId, ctx.RequestAborted);
            return WithSecret(ctx, 200, ClientView(client, user, now), secret);
        }).RequireRateLimiting(RateLimitPolicies.Credentials);

        g.MapPost("/{id:long}/finish-rotation", async (long id, HttpContext ctx, CashDb db, Audit audit) =>
        {
            var client = await LoadClient(db, id, ctx.RequestAborted);
            if (client.PreviousSecretHash is null) return Results.Problem("Ротация не выполняется.", statusCode: 409, extensions: new Dictionary<string, object?> { ["code"] = "integration_rotation_absent" });
            IntegrationCredentials.FinishRotation(client);
            await db.SaveChangesAsync(ctx.RequestAborted);
            await audit.Add(ctx.UserId(), "integration_client_rotation_finished", "integration_client", client.Id, new { client.ClientId });
            return Results.Ok(ClientView(client, null, DateTime.UtcNow));
        });

        g.MapPost("/{id:long}/deactivate", async (long id, HttpContext ctx, CashDb db, Audit audit) =>
        {
            var client = await LoadClient(db, id, ctx.RequestAborted);
            if (!client.Active) return Results.Problem("Интеграционный клиент уже отключён.", statusCode: 409, extensions: new Dictionary<string, object?> { ["code"] = "integration_client_inactive" });
            IntegrationCredentials.Deactivate(client, DateTime.UtcNow);
            await db.SaveChangesAsync(ctx.RequestAborted);
            await audit.Add(ctx.UserId(), "integration_client_deactivated", "integration_client", client.Id, new { client.ClientId });
            return Results.Ok(ClientView(client, null, DateTime.UtcNow));
        });
    }
}
