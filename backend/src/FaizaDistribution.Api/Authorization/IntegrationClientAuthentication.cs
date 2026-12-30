using System.Security.Claims;
using System.Text.Encodings.Web;
using FaizaDistribution.Application;
using FaizaDistribution.Infrastructure;
using FaizaDistribution.Infrastructure.Settings;
using Microsoft.AspNetCore.Authentication;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace FaizaDistribution.Api;

/// <summary>
/// F-013 / D-V11-009: аутентификация служебного клиента Integration API по заголовку
/// <c>Authorization: Integration &lt;clientId&gt;.&lt;secret&gt;</c>. Клиент получает роли закреплённого сотрудника,
/// прочитанные из базы на каждом запросе, и свои области доступа. Вне <c>/api/integration/v1</c> такие данные не принимаются.
/// </summary>
public sealed class IntegrationClientHandler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string ClientClaim = "integration_client", SystemClaim = "integration_system", ScopeClaim = "integration_scope", SecretClaim = "integration_secret";
    public const string Root = "/api/integration/v1";

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!IntegrationCredentials.HasScheme(Request.Headers.Authorization)) return AuthenticateResult.NoResult();
        if (!Request.Path.StartsWithSegments(Root, StringComparison.OrdinalIgnoreCase)) return AuthenticateResult.Fail("Integration credentials are accepted only by the integration API.");
        if (!IntegrationCredentials.TryParse(Request.Headers.Authorization, out var clientId, out var secret)) return AuthenticateResult.Fail("Malformed integration credentials.");

        var db = Context.RequestServices.GetRequiredService<CashDb>();
        var client = await db.IntegrationClients.AsNoTracking().SingleOrDefaultAsync(x => x.ClientId == clientId, Context.RequestAborted);
        if (client is null) return AuthenticateResult.Fail("Unknown integration client.");
        var now = DateTime.UtcNow;
        var match = IntegrationCredentials.Verify(client, secret, now);
        var user = match == IntegrationSecretMatch.None ? null : await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == client.ServiceUserId, Context.RequestAborted);
        if (match == IntegrationSecretMatch.None || user is null || !user.Active)
        {
            var reason = !client.Active ? "client_deactivated" : match == IntegrationSecretMatch.None ? "invalid_secret" : "service_user_inactive";
            // Анонимные попытки не должны бесконечно наполнять журнал: одна запись на клиента и причину в минуту.
            if (Context.RequestServices.GetRequiredService<IntegrationDenialWindow>().TryRecord(client.Id, reason, now))
                await new Audit(db).Add(client.ServiceUserId, "integration_client_denied", "integration_client", client.Id,
                    new { clientId = client.ClientId, reason, method = Request.Method, path = Request.Path.Value },
                    new AuditScope(Reason: reason switch
                    {
                        "client_deactivated" => IntegrationRules.ClientDeactivatedReason,
                        "invalid_secret" => IntegrationRules.InvalidSecretReason,
                        _ => IntegrationRules.ServiceUserInactiveReason,
                    }, Result: "denied"));
            return AuthenticateResult.Fail("Integration client rejected.");
        }

        var roles = await db.UserRoles.Where(x => x.UserId == user.Id).Select(x => x.Role.Code).ToListAsync(Context.RequestAborted);
        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(ClientClaim, client.Id.ToString(System.Globalization.CultureInfo.InvariantCulture)),
            new(SystemClaim, client.System),
            new(SecretClaim, match == IntegrationSecretMatch.Previous ? "previous" : "current"),
        };
        claims.AddRange(roles.Select(r => new Claim(ClaimTypes.Role, r)));
        claims.AddRange(client.Scopes.Select(s => new Claim(ScopeClaim, s)));
        var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, Scheme.Name, ClaimTypes.NameIdentifier, ClaimTypes.Role));
        return AuthenticateResult.Success(new AuthenticationTicket(principal, Scheme.Name));
    }
}

public static class IntegrationPrincipal
{
    public static long? ClientId(this ClaimsPrincipal user) =>
        long.TryParse(user.FindFirstValue(IntegrationClientHandler.ClientClaim), out var id) ? id : null;

    public static bool IsIntegrationClient(this ClaimsPrincipal user) => user.ClientId() is not null;

    public static string? IntegrationSystem(this ClaimsPrincipal user) => user.FindFirstValue(IntegrationClientHandler.SystemClaim);

    /// <summary>
    /// Проверка для AccessMiddleware вместо сеанса браузера: клиент работает только внутри Integration API,
    /// без ERP-only ролей и с тем же разделением обязанностей администратора, что и у сотрудника. null — доступ разрешён.
    /// </summary>
    public static (int Status, string Detail, string Code)? Gate(HttpContext c, SecuritySettings security)
    {
        if (!c.Request.Path.StartsWithSegments(IntegrationClientHandler.Root, StringComparison.OrdinalIgnoreCase))
            return (403, "Интеграционный клиент работает только с Integration API.", "integration_scope");
        var roles = c.User.FindAll(ClaimTypes.Role).Select(x => x.Value).ToList();
        if (ErpRoles.ErpOnly(roles) || roles.Count == 0) return (403, "Раздел недоступен для вашей роли.", "integration_scope");
        if (FinancialDutyPolicy.Denies(c.Request.Method, c.Request.Path, roles, security.SeparateAdminDuties))
            return (403, "Администратор не выполняет финансовые операции. Назначьте сотруднику роль бухгалтера или кассира.", "separation_of_duties");
        return null;
    }
}

/// <summary>
/// Фильтр группы Integration API: для служебного клиента — область доступа, своя система, индивидуальный лимит
/// и запись обращения в журнал. Запросы сотрудников с JWT проходят без изменений.
/// </summary>
public sealed class IntegrationClientFilter(CashDb db, IntegrationClientThrottle throttle) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var c = context.HttpContext;
        if (c.User.ClientId() is not { } id) return await next(context);
        var client = await db.IntegrationClients.AsNoTracking().SingleAsync(x => x.Id == id, c.RequestAborted);
        var user = c.UserId();
        var method = c.Request.Method;
        var path = c.Request.Path.Value;

        var scope = IntegrationScopes.Required(method, path);
        if (scope is null || !client.Scopes.Contains(scope))
            return await Denied(client, user, "scope", scope, path, method, "Области доступа клиента недостаточно для этого запроса.", "integration_scope", 403);
        if (!throttle.TryAcquire(client.Id, client.RateLimitPerMinute, DateTime.UtcNow))
            return Results.Problem("Превышен лимит запросов интеграционного клиента. Повторите позже.", statusCode: 429,
                extensions: new Dictionary<string, object?> { ["code"] = "integration_rate_limited" });
        // Клиент пишет и читает обмен только своей системы.
        var requested = context.Arguments.Select(a => a switch
        {
            IntegrationCounterpartyInput x => x.System,
            IntegrationSettlementInput x => x.System,
            IntegrationCounterpartyUpdateInput x => x.System,
            IntegrationAcknowledgementInput x => x.System,
            _ => null,
        }).FirstOrDefault(x => x is not null) ?? (string?)c.Request.Query["system"];
        if (requested is not null && !string.Equals(requested.Trim(), client.System, StringComparison.OrdinalIgnoreCase))
            return await Denied(client, user, "system", scope, path, method, "Клиент обменивается данными только своей системы.", "integration_system", 403);

        object? result;
        try { result = await next(context); }
        catch (BusinessException ex) { await Called(client, user, scope, path, method, ex.StatusCode, c); throw; }
        await Called(client, user, scope, path, method, result is IStatusCodeHttpResult s ? s.StatusCode ?? 200 : c.Response.StatusCode, c);
        return result;
    }

    async Task Called(Domain.IntegrationClient client, Guid user, string scope, string? path, string method, int status, HttpContext c)
    {
        var now = DateTime.UtcNow;
        db.ChangeTracker.Clear();
        await new Audit(db).Add(user, "integration_client_call", "integration_client", client.Id,
            new { clientId = client.ClientId, scope, method, path, status, secret = c.User.FindFirstValue(IntegrationClientHandler.SecretClaim) },
            new AuditScope(Result: status < 400 ? "success" : "failed"));
        // Время последнего обращения пишется не чаще раза в минуту.
        await db.IntegrationClients.Where(x => x.Id == client.Id && (x.LastUsedAt == null || x.LastUsedAt < now.AddMinutes(-1)))
            .ExecuteUpdateAsync(x => x.SetProperty(p => p.LastUsedAt, now));
    }

    async Task<IResult> Denied(Domain.IntegrationClient client, Guid user, string reason, string? scope, string? path, string method, string detail, string code, int status)
    {
        await new Audit(db).Add(user, "integration_client_denied", "integration_client", client.Id,
            new { clientId = client.ClientId, reason, scope, method, path }, new AuditScope(Result: "denied"));
        return Results.Problem(detail, statusCode: status, extensions: new Dictionary<string, object?> { ["code"] = code });
    }
}
