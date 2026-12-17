using Microsoft.Extensions.Options;
using FaizaDistribution.Infrastructure.Settings;
using FaizaDistribution.Infrastructure;
using Microsoft.EntityFrameworkCore;
namespace FaizaDistribution.Api.Middleware;

public sealed class AccessMiddleware(RequestDelegate next)
{
    /// <summary>Маршруты, доступные заблокированному сеансу: состояние, разблокировка и выход.</summary>
    private static readonly string[] LockedAllowed = ["/api/auth/session", "/api/auth/unlock", "/api/auth/logout", "/api/auth/me", "/api/time"];

    private static Task Deny(HttpContext c, int status, string detail, string code) =>
        Results.Problem(detail, statusCode: status, extensions: new Dictionary<string, object?> { ["code"] = code }).ExecuteAsync(c);

    public async Task InvokeAsync(HttpContext c, CashDb db, IOptions<SecuritySettings> security)
    {
        if(c.User.Identity?.IsAuthenticated != true) { await next(c); return; }
        // F-013: служебный клиент Integration API не имеет сеанса браузера; его секрет, сотрудник и роли проверены в IntegrationClientHandler.
        if(c.User.IsIntegrationClient()) { if(IntegrationPrincipal.Gate(c,security.Value) is { } no) await Deny(c,no.Status,no.Detail,no.Code); else await next(c); return; }
        var userId = c.UserId();
        var path=(c.Request.Path.Value ?? "").TrimEnd('/');
        if(path.Length==0)path="/";
        // Касса, доступ к которой проверяется в конце (кроме администратора): маршрут /api/cashboxes/{id},
        // касса операции /api/operations/{id} или параметр cashboxId.
        var claimAdmin = c.User.IsInRole("admin");
        long? queryBox = long.TryParse(c.Request.Query["cashboxId"],out var b) ? b : null;
        long? routeBox = null, routeOperation = null;
        if(c.Request.RouteValues.TryGetValue("id",out var raw) && long.TryParse(raw?.ToString(),out var id))
        {
            if(path.StartsWith("/api/cashboxes/",StringComparison.OrdinalIgnoreCase)) routeBox=id;
            if(path.StartsWith("/api/operations/",StringComparison.OrdinalIgnoreCase)) routeOperation=id;
        }
        var requestedBox = routeBox ?? queryBox;

        // F-026: пользователь, роли, сеанс, интервал блокировки и доступ к кассе — одним запросом (было до 6).
        // Без кэша: отзыв сеанса, смена ролей, пароля и блокировка учётной записи действуют на следующем же запросе.
        var sid = c.SessionId();
        var user = await AccessSnapshot.Load(db, userId, sid, claimAdmin ? null : requestedBox, claimAdmin ? null : routeOperation);
        if(user == null || !user.Active || (c.User.FindFirst("session_version")?.Value ?? "0") != user.SessionVersion.ToString(System.Globalization.CultureInfo.InvariantCulture)) { await Deny(c,401,"Сеанс недействителен. Выполните вход.","session_revoked"); return; }
        // Read current roles: disabling a role takes effect before JWT expiry.
        var roles = user.Roles;
        if(c.User.FindAll(System.Security.Claims.ClaimTypes.Role).Any(x=>!roles.Contains(x.Value))) { await Deny(c,401,"Сеанс недействителен. Выполните вход.","session_revoked"); return; }

        // Состояние сеанса проверяется на сервере: отозванный, просроченный или заблокированный сеанс не изменяет данные.
        var session = sid is null ? null : user.Session?.ToSession();
        var now = DateTime.UtcNow;
        if(session is null || session.UserId!=userId || !Sessions.IsAlive(session,now)) { await Deny(c,401,"Сеанс завершён. Выполните вход.","session_revoked"); return; }
        var idle = user.IdleLockMinutes ?? throw new InvalidOperationException("Organization settings are missing.");
        if(Sessions.IsLocked(session,idle,now))
        {
            if(session.LockedAt is null)
            {
                // Простой дольше интервала: сеанс блокируется на сервере тем же моментом, что и в браузере.
                var lockedAt = session.LastActivityAt.AddMinutes(idle);
                if(await db.Sessions.Where(x=>x.Id==session.Id&&x.LockedAt==null).ExecuteUpdateAsync(s=>s.SetProperty(x=>x.LockedAt,lockedAt))>0)
                    await new Audit(db).Add(userId,"session_locked","user",null,new{sessionId=session.Id,manual=false});
            }
            if(!LockedAllowed.Any(x=>string.Equals(path,x,StringComparison.OrdinalIgnoreCase))) { await Deny(c,423,"Рабочее место заблокировано. Подтвердите личность, чтобы продолжить.","session_locked"); return; }
        }
        else if(!c.Request.Headers.ContainsKey(Sessions.BackgroundHeader) && now-session.LastActivityAt>TimeSpan.FromSeconds(15))
        {
            // Фоновые запросы (заголовок X-Faiza-Background) не продлевают активность.
            await db.Sessions.Where(x=>x.Id==session.Id&&x.LockedAt==null).ExecuteUpdateAsync(s=>s.SetProperty(x=>x.LastActivityAt,now));
        }

        if(user.MustChangePassword && !c.Request.Path.StartsWithSegments("/api/auth")) { await Deny(c,403,"Сначала смените первоначальный пароль.","password_change_required"); return; }
        if(TwoFactor.SetupRequired(security.Value,user.TotpEnabled,roles) && !c.Request.Path.StartsWithSegments("/api/auth") && !c.Request.Path.StartsWithSegments("/api/time")) { await Deny(c,403,"Для вашей роли обязателен двухфакторный вход. Включите его, чтобы продолжить.","two_factor_setup_required"); return; }
        // Разделение обязанностей: администратор управляет системой, но без явно назначенной финансовой роли
        // не создаёт, не проводит, не согласует и не сторнирует финансовые документы.
        if(FinancialDutyPolicy.Denies(c.Request.Method, c.Request.Path, roles, security.Value.SeparateAdminDuties))
        { await Deny(c,403,"Администратор не выполняет финансовые операции. Назначьте сотруднику роль бухгалтера или кассира.","separation_of_duties"); return; }
        // ERP-роли (кладовщик, торговый представитель, логист, маркетолог) не видят кассу, финансы и администрирование.
        if(ErpRoles.ErpOnly(roles) && !ErpRoles.Allows(c.Request.Path,c.Request.Method,roles)) { await Deny(c,403,"Раздел недоступен для вашей роли.","erp_scope"); return; }
        if(claimAdmin||roles.Contains("director")||roles.Contains("cfo")) { await next(c); return; }
        // Касса операции взята из той же выборки; несуществующая операция здесь не проверяется (обработчик вернёт 404).
        long? box = routeOperation.HasValue ? user.OperationCashboxId : requestedBox;
        var allowed = routeOperation.HasValue ? user.OperationCashboxAllowed : user.CashboxAllowed;
        if(box.HasValue && !allowed) { c.Response.StatusCode=403; return; }
        // Mutation handlers authorize the typed cashbox ID inside their transaction.
        // List endpoints must never leak unassigned cashboxes or operations.
        if(c.Request.Method=="GET" && string.Equals(path,"/api/operations",StringComparison.OrdinalIgnoreCase) && box==null) { await Results.Problem("Выберите доступную кассу.",statusCode:400).ExecuteAsync(c); return; }
        await next(c);
    }
}
