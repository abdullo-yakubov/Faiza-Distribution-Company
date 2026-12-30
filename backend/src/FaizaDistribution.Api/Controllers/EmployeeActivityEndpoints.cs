using FaizaDistribution.Infrastructure;
using FaizaDistribution.Application;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace FaizaDistribution.Api;

public static partial class ApiEndpoints
{
    private sealed record ActivityPulse(string? Module);
    private static readonly HashSet<string> ActivityModules = new(StringComparer.Ordinal)
    {
        "overview", "dashboard", "operations", "approvals", "shifts", "transfers", "debts", "branches", "company",
        "partners", "representatives", "cashboxes", "counterparties", "categories", "reports", "audit", "users", "hr",
        "backups", "settings", "security", "banks", "budgets", "catalog", "profiles", "purchases", "products", "stock",
        "stockdocs", "warehouses", "sales", "logistics", "marketing", "insights", "equipment", "activity",
        "workspace", "executive", "fincenter", "approvalcenter", "strategy", "processes", "orgchart", "branchcenter",
        "accesscenter", "requests", "mytrips", "exchange", "verify"
    };

    private static int ActivityDetailDays(IConfiguration cfg) => Math.Clamp(cfg.GetValue<int?>("Activity:DetailDays") ?? 90, 30, 365);
    private static int ActivityDailyDays(IConfiguration cfg) => Math.Clamp(cfg.GetValue<int?>("Activity:DailyDays") ?? 730, 366, 1825);

    private static void MapEmployeeActivity(WebApplication app)
    {
        app.MapPost("/api/activity/pulse", [Authorize] async (ActivityPulse input, HttpContext ctx, CashDb db) =>
        {
            if (input.Module is null || !ActivityModules.Contains(input.Module)) return Results.BadRequest();
            if (ctx.Request.Headers.ContainsKey(Sessions.BackgroundHeader)) return Results.BadRequest();
            var sessionId = ctx.SessionId();
            if (sessionId is null) return Results.Unauthorized();
            var branchId = await db.EmployeeProfiles.AsNoTracking().Where(x => x.UserId == ctx.UserId()).Select(x => x.BranchId).SingleOrDefaultAsync(ctx.RequestAborted) ?? 0;
            await RecordActivityPulse(db, ctx.UserId(), sessionId.Value, branchId, input.Module, ctx.RequestAborted);
            return Results.NoContent();
        }).RequireRateLimiting(RateLimitPolicies.Session);

        app.MapGet("/api/activity/me", [Authorize] (HttpContext ctx, CashDb db, IConfiguration cfg, int? year) =>
            ActivitySummary(db, cfg, ctx.UserId(), null, year, ctx.RequestAborted)).RequireRateLimiting(RateLimitPolicies.Analytics);

        app.MapGet("/api/activity/employees/{id:guid}", [Authorize] async (Guid id, HttpContext ctx, CashDb db, ICashboxAccess access, IConfiguration cfg, int? year) =>
        {
            var scope = await ActivityScope(id, ctx, db, access);
            return scope.Allowed ? await ActivitySummary(db, cfg, id, scope.Branch, year, ctx.RequestAborted) : Results.Forbid();
        }).RequireRateLimiting(RateLimitPolicies.Analytics);

        app.MapGet("/api/activity/me/day", [Authorize] (HttpContext ctx, CashDb db, IConfiguration cfg, DateOnly date) =>
            ActivityDay(db, cfg, ctx.UserId(), null, date, ctx.RequestAborted)).RequireRateLimiting(RateLimitPolicies.Analytics);

        app.MapGet("/api/activity/employees/{id:guid}/day", [Authorize] async (Guid id, HttpContext ctx, CashDb db, ICashboxAccess access, IConfiguration cfg, DateOnly date) =>
        {
            var scope = await ActivityScope(id, ctx, db, access);
            return scope.Allowed ? await ActivityDay(db, cfg, id, scope.Branch, date, ctx.RequestAborted) : Results.Forbid();
        }).RequireRateLimiting(RateLimitPolicies.Analytics);

        app.MapGet("/api/activity/team", [Authorize] async (HttpContext ctx, CashDb db, ICashboxAccess access) =>
        {
            var global = ctx.User.IsInRole("superadmin") || ctx.User.IsInRole("director");
            if (!global && !ctx.User.IsInRole("branch_manager")) return Results.Forbid();
            var allowed = global ? null : await BranchScope.Allowed(ctx, db, access) ?? [];
            var query = from user in db.Users.AsNoTracking()
                        join profile in db.EmployeeProfiles.AsNoTracking() on user.Id equals profile.UserId
                        where user.Active && (allowed == null || profile.BranchId != null && allowed.Contains(profile.BranchId.Value))
                        orderby user.FullName
                        select new { user.Id, user.FullName, profile.BranchId, profile.Position };
            return Results.Ok(await query.Take(500).ToListAsync(ctx.RequestAborted));
        }).RequireRateLimiting(RateLimitPolicies.Analytics);
    }

    private static async Task RecordActivityPulse(CashDb db, Guid userId, Guid sessionId, long branchId, string module, CancellationToken ct)
    {
        await using var connection = new NpgsqlConnection(db.Database.GetConnectionString());
        await connection.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var now = DateTime.UtcNow;
        await using (var insert = new NpgsqlCommand("INSERT INTO \"EmployeeActivityCursor\" (\"UserId\", \"LastPulseAt\") VALUES (@user, @now) ON CONFLICT DO NOTHING", connection, transaction))
        {
            insert.Parameters.AddWithValue("user", userId); insert.Parameters.AddWithValue("now", now);
            await insert.ExecuteNonQueryAsync(ct);
        }
        DateTime previous;
        await using (var select = new NpgsqlCommand("SELECT \"LastPulseAt\" FROM \"EmployeeActivityCursor\" WHERE \"UserId\"=@user FOR UPDATE", connection, transaction))
        {
            select.Parameters.AddWithValue("user", userId);
            previous = (DateTime)(await select.ExecuteScalarAsync(ct) ?? now);
        }
        var gap = now - previous;
        var seconds = gap.TotalSeconds is >= 45 and <= 90 ? Math.Min(60, (int)gap.TotalSeconds) : 0;
        await using (var update = new NpgsqlCommand("UPDATE \"EmployeeActivityCursor\" SET \"LastPulseAt\"=@now WHERE \"UserId\"=@user", connection, transaction))
        {
            update.Parameters.AddWithValue("user", userId); update.Parameters.AddWithValue("now", now);
            await update.ExecuteNonQueryAsync(ct);
        }
        if (seconds > 0)
        {
            var day = Local.Today;
            await using var sample = new NpgsqlCommand("INSERT INTO \"EmployeeActivitySamples\" (\"UserId\", \"SessionId\", \"At\", \"Day\", \"Module\", \"BranchId\", \"ActiveSeconds\") VALUES (@user,@session,@now,@day,@module,@branch,@seconds)", connection, transaction);
            sample.Parameters.AddWithValue("user", userId); sample.Parameters.AddWithValue("session", sessionId); sample.Parameters.AddWithValue("now", now);
            sample.Parameters.AddWithValue("day", day); sample.Parameters.AddWithValue("module", module); sample.Parameters.AddWithValue("branch", branchId); sample.Parameters.AddWithValue("seconds", seconds);
            await sample.ExecuteNonQueryAsync(ct);
            await using var daily = new NpgsqlCommand("INSERT INTO \"EmployeeActivityDays\" (\"UserId\", \"Day\", \"Module\", \"BranchId\", \"ActiveSeconds\") VALUES (@user,@day,@module,@branch,@seconds) ON CONFLICT (\"UserId\",\"Day\",\"Module\",\"BranchId\") DO UPDATE SET \"ActiveSeconds\"=\"EmployeeActivityDays\".\"ActiveSeconds\"+EXCLUDED.\"ActiveSeconds\"", connection, transaction);
            daily.Parameters.AddWithValue("user", userId); daily.Parameters.AddWithValue("day", day); daily.Parameters.AddWithValue("module", module); daily.Parameters.AddWithValue("branch", branchId); daily.Parameters.AddWithValue("seconds", seconds);
            await daily.ExecuteNonQueryAsync(ct);
        }
        await transaction.CommitAsync(ct);
    }

    private static readonly HashSet<string> CompletedActions = new(StringComparer.Ordinal)
    {
        "operation_posted", "shift_closed", "cash_transit_received", "financial_period_closed",
        "stock_document_posted", "stock_transfer_received", "purchase_order_received", "purchase_order_closed", "sales_order_closed",
        "shipment_posted", "shipment_delivered", "customer_return_posted", "trip_completed", "vehicle_maintenance_done", "campaign_completed",
        "dist_equipment_install", "dist_equipment_return", "dist_equipment_repair", "dist_equipment_write_off",
        "bank_statement_imported", "hr_employee_dismissed", "crm_next_action_done"
    };

    private static string? ActionModule(string action) => action switch
    {
        _ when action.StartsWith("data_", StringComparison.Ordinal) => null,
        _ when action.StartsWith("dist_equipment_", StringComparison.Ordinal) => "equipment",
        _ when action.StartsWith("dist_product_", StringComparison.Ordinal) || action.StartsWith("dist_package_", StringComparison.Ordinal) || action.StartsWith("dist_price_", StringComparison.Ordinal) => "products",
        _ when action.StartsWith("dist_warehouse_", StringComparison.Ordinal) || action.StartsWith("dist_zone_", StringComparison.Ordinal) || action.StartsWith("dist_location_", StringComparison.Ordinal) => "warehouses",
        _ when action.StartsWith("dist_partner_", StringComparison.Ordinal) => "profiles",
        _ when action.StartsWith("dist_", StringComparison.Ordinal) => "catalog",
        _ when action.StartsWith("stock_", StringComparison.Ordinal) => "stockdocs",
        _ when action.StartsWith("purchase_", StringComparison.Ordinal) => "purchases",
        _ when action.StartsWith("sales_", StringComparison.Ordinal) || action.StartsWith("shipment_", StringComparison.Ordinal) || action.StartsWith("customer_return_", StringComparison.Ordinal) => "sales",
        _ when action.StartsWith("crm_", StringComparison.Ordinal) => "partners",
        _ when action.StartsWith("trip_", StringComparison.Ordinal) || action.StartsWith("vehicle_", StringComparison.Ordinal) || action.StartsWith("driver_", StringComparison.Ordinal) => "logistics",
        _ when action.StartsWith("campaign_", StringComparison.Ordinal) || action.StartsWith("marketing_", StringComparison.Ordinal) => "marketing",
        _ when action.StartsWith("hr_", StringComparison.Ordinal) => "hr",
        _ when action.StartsWith("operation_", StringComparison.Ordinal) || action.StartsWith("shift_", StringComparison.Ordinal) || action.StartsWith("cash_", StringComparison.Ordinal) => "operations",
        _ when action.StartsWith("bank_", StringComparison.Ordinal) => "banks",
        _ when action.StartsWith("budget_", StringComparison.Ordinal) || action.StartsWith("scenario_", StringComparison.Ordinal) => "budgets",
        _ when action.StartsWith("payment_", StringComparison.Ordinal) || action.StartsWith("planned_payment_", StringComparison.Ordinal) => "debts",
        _ when action.StartsWith("user_", StringComparison.Ordinal) => "users",
        _ => null
    };

    /// <summary>
    /// Кто может смотреть активность сотрудника: он сам, superadmin и director — целиком,
    /// branch_manager — только сотрудника своего филиала и только данные этого филиала.
    /// </summary>
    private static async Task<(bool Allowed, long? Branch)> ActivityScope(Guid id, HttpContext ctx, CashDb db, ICashboxAccess access)
    {
        if (id == ctx.UserId() || ctx.User.IsInRole("superadmin") || ctx.User.IsInRole("director")) return (true, null);
        if (!ctx.User.IsInRole("branch_manager")) return (false, null);
        var branch = await db.EmployeeProfiles.AsNoTracking().Where(x => x.UserId == id).Select(x => x.BranchId).SingleOrDefaultAsync(ctx.RequestAborted);
        var allowed = await BranchScope.Allowed(ctx, db, access) ?? [];
        return branch is not null && allowed.Contains(branch.Value) ? (true, branch) : (false, null);
    }

    private static long AuditBranch(long? branchId, long? cashboxId, IReadOnlyDictionary<long, long> boxBranches) =>
        branchId ?? (cashboxId is { } box && boxBranches.TryGetValue(box, out var value) ? value : 0);

    /// <summary>Хронология одного дня: бизнес-события сотрудника и активное время по модулям.</summary>
    private static async Task<IResult> ActivityDay(CashDb db, IConfiguration cfg, Guid userId, long? branchId, DateOnly date, CancellationToken ct)
    {
        if (date.Year < 2020 || date > Local.Today) return Results.BadRequest();
        if (!await db.Users.AsNoTracking().AnyAsync(x => x.Id == userId, ct)) return Results.NotFound();
        var zone = TimeZoneInfo.FindSystemTimeZoneById("Asia/Dushanbe");
        var fromUtc = TimeZoneInfo.ConvertTimeToUtc(date.ToDateTime(TimeOnly.MinValue), zone);
        var toUtc = TimeZoneInfo.ConvertTimeToUtc(date.AddDays(1).ToDateTime(TimeOnly.MinValue), zone);
        var selectedBranch = branchId ?? 0;
        var retentionStart = Local.Today.AddDays(-ActivityDailyDays(cfg));
        var daily = await db.Database.SqlQueryRaw<ActivityDailyRow>("SELECT \"Day\", \"Module\", \"ActiveSeconds\" FROM \"EmployeeActivityDays\" WHERE \"UserId\"={0} AND \"Day\"={1} AND \"Day\">={2} AND ({3}=0 OR \"BranchId\"={3})", userId, date, retentionStart, selectedBranch).ToListAsync(ct);
        var audit = await db.AuditEvents.AsNoTracking()
            .Where(x => x.UserId == userId && x.CreatedAt >= fromUtc && x.CreatedAt < toUtc && x.Result == "success" && !x.Action.StartsWith("data_"))
            .OrderBy(x => x.CreatedAt).ThenBy(x => x.Id)
            .Select(x => new { x.Id, x.Action, x.Entity, x.EntityId, x.CreatedAt, x.BranchId, x.CashboxId }).Take(1000).ToListAsync(ct);
        var boxBranches = await db.Cashboxes.AsNoTracking().ToDictionaryAsync(x => x.Id, x => x.BranchId, ct);
        var events = audit
            .Where(x => branchId is null || AuditBranch(x.BranchId, x.CashboxId, boxBranches) == branchId.Value)
            .Select(x => new { x.Id, x.Action, x.Entity, x.EntityId, at = DateTime.SpecifyKind(x.CreatedAt, DateTimeKind.Utc), module = ActionModule(x.Action) })
            .Where(x => x.module is not null)
            .Select(x => new { x.Id, x.at, x.Action, actionName = AuditEndpoints.ActionName(x.Action), x.module, x.Entity, x.EntityId, completed = CompletedActions.Contains(x.Action) })
            .ToArray();
        var modules = daily.GroupBy(x => x.Module).Select(g => new { module = g.Key, activeSeconds = g.Sum(x => x.ActiveSeconds) }).OrderByDescending(x => x.activeSeconds).ToArray();
        return Results.Ok(new
        {
            day = date, activeSeconds = modules.Sum(x => x.activeSeconds), actions = events.Length, completed = events.Count(x => x.completed),
            firstAt = events.FirstOrDefault()?.at, lastAt = events.LastOrDefault()?.at, modules, events, truncated = audit.Count == 1000
        });
    }

    private static async Task<IResult> ActivitySummary(CashDb db, IConfiguration cfg, Guid userId, long? branchId, int? year, CancellationToken ct)
    {
        var selected = year ?? Local.Today.Year;
        if (selected < 2020 || selected > Local.Today.Year) return Results.BadRequest();
        var employee = await db.Users.AsNoTracking().Where(x => x.Id == userId).Select(x => new { x.Id, x.FullName }).SingleOrDefaultAsync(ct);
        if (employee is null) return Results.NotFound();
        var start = new DateOnly(selected, 1, 1);
        var end = new DateOnly(selected + 1, 1, 1);
        var retentionStart = Local.Today.AddDays(-ActivityDailyDays(cfg));
        var selectedBranch = branchId ?? 0;
        var daily = await db.Database.SqlQueryRaw<ActivityDailyRow>("SELECT \"Day\", \"Module\", \"ActiveSeconds\" FROM \"EmployeeActivityDays\" WHERE \"UserId\"={0} AND \"Day\">={1} AND \"Day\"<{2} AND \"Day\">={3} AND ({4}=0 OR \"BranchId\"={4})", userId, start, end, retentionStart, selectedBranch).ToListAsync(ct);
        var fromUtc = DateTime.SpecifyKind(start.ToDateTime(TimeOnly.MinValue).AddDays(-1), DateTimeKind.Utc);
        var toUtc = DateTime.SpecifyKind(end.ToDateTime(TimeOnly.MinValue).AddDays(1), DateTimeKind.Utc);
        var audit = await db.AuditEvents.AsNoTracking().Where(x => x.UserId == userId && x.CreatedAt >= fromUtc && x.CreatedAt < toUtc && x.Result == "success")
            .Select(x => new { x.Action, x.CreatedAt, x.BranchId, x.CashboxId }).ToListAsync(ct);
        var boxBranches = await db.Cashboxes.AsNoTracking().ToDictionaryAsync(x => x.Id, x => x.BranchId, ct);
        var zone = TimeZoneInfo.FindSystemTimeZoneById("Asia/Dushanbe");
        var activity = audit.Select(x => new { Day = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(x.CreatedAt, DateTimeKind.Utc), zone)), x.Action, Branch = AuditBranch(x.BranchId, x.CashboxId, boxBranches) })
            .Where(x => x.Day >= start && x.Day < end && (branchId is null || x.Branch == branchId.Value))
            .Select(x => new { x.Day, Module = ActionModule(x.Action), Completed = CompletedActions.Contains(x.Action) })
            .Where(x => x.Module is not null).ToArray();
        var days = Enumerable.Range(0, end.DayNumber - start.DayNumber).Select(offset =>
        {
            var day = start.AddDays(offset);
            return new { day, activeSeconds = daily.Where(x => x.Day == day).Sum(x => x.ActiveSeconds), actions = activity.Count(x => x.Day == day), completed = activity.Count(x => x.Day == day && x.Completed) };
        }).ToArray();
        var modules = daily.Select(x => x.Module).Concat(activity.Select(x => x.Module!)).Distinct().Order().Select(module => new
        {
            module, activeSeconds = daily.Where(x => x.Module == module).Sum(x => x.ActiveSeconds),
            actions = activity.Count(x => x.Module == module), completed = activity.Count(x => x.Module == module && x.Completed)
        }).ToArray();
        return Results.Ok(new { employee, year = selected, days, modules, totals = new { activeSeconds = days.Sum(x => x.activeSeconds), actions = activity.Length, completed = activity.Count(x => x.Completed), activeDays = days.Count(x => x.activeSeconds > 0 || x.actions > 0) },
            retention = new { detailDays = ActivityDetailDays(cfg), dailyDays = ActivityDailyDays(cfg) }, activeTimeAvailableSince = "deployment", timeZone = "Asia/Dushanbe" });
    }

    private sealed class ActivityDailyRow
    {
        public DateOnly Day { get; set; }
        public string Module { get; set; } = "";
        public int ActiveSeconds { get; set; }
    }
}
