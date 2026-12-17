using FaizaDistribution.Application;
using FaizaDistribution.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Api;

// M04: read-only view of server decisions. Roles are changed only through /api/users with its own guards.
public static partial class EnterpriseApi
{
    static readonly string[] AccessActions =
    [
        "user_created", "user_updated", "user_roles_changed", "user_role_change_denied", "user_modify_denied", "user_blocked",
        "user_password_reset", "user_sessions_revoked", "access_denied", "delegation_created", "delegation_revoked", "org_assignment_changed",
    ];

    static void MapAccessCenter(WebApplication app)
    {
        var g = app.MapGroup("/api/access");

        g.MapGet("/roles", () => Results.Ok(new
        {
            modules = PermissionRegistry.Modules,
            actions = PermissionRegistry.Actions,
            roles = PermissionRegistry.Roles.Select(r => new
            {
                r.Number, r.Code, r.Canonical, r.Name, r.Responsibility, r.Scope, r.Permissions,
                conflicts = PermissionRegistry.Roles.Where(o => o.Code != r.Code)
                    .SelectMany(o => PermissionRegistry.Conflicts([r.Code, o.Code]).Select(c => new { with = o.Code, c.Blocking, c.Reason })),
            }),
        })).RequirePermission("access.read");

        g.MapGet("/me", async (HttpContext ctx, CashDb db) =>
        {
            var roles = ctx.User.RoleCodes();
            var delegations = await PermissionAccess.Delegations(db, ctx.UserId(), ctx.RequestAborted);
            var permissions = PermissionRegistry.Permissions(roles);
            permissions.UnionWith(delegations.Select(d => d.Permission));
            return Results.Ok(new
            {
                roles,
                permissions = permissions.Order(),
                delegations = delegations.Select(d => new { d.Id, d.From, d.Permission, d.BranchId, d.EndsAt }),
            });
        }).RequireAuthorization();

        g.MapGet("/users", async (HttpContext ctx, CashDb db) => Results.Ok(await AccessUsers(db, ctx.RequestAborted)))
            .RequirePermission("access.read");

        g.MapGet("/users/{id:guid}/effective", async (Guid id, HttpContext ctx, CashDb db) =>
        {
            var ct = ctx.RequestAborted;
            var user = await db.Users.AsNoTracking().Where(u => u.Id == id)
                .Select(u => new { u.Id, u.FullName, u.Active, roles = u.UserRoles.Select(r => r.Role.Code).ToList() }).SingleOrDefaultAsync(ct);
            if (user is null) return Results.NotFound();
            var delegations = user.Active ? await PermissionAccess.Delegations(db, id, ct) : [];
            var branchIds = await PermissionAccess.BranchesOf(db, id, user.roles, ct);
            var branches = branchIds is null ? null : await db.Branches.Where(b => branchIds.Contains(b.Id)).OrderBy(b => b.Name).Select(b => b.Name).ToListAsync(ct);
            var cashboxes = await db.CashAccess.Where(a => a.UserId == id).Join(db.Cashboxes, a => a.CashboxId, c => c.Id, (_, c) => c.Name).OrderBy(n => n).ToListAsync(ct);
            return Results.Ok(new
            {
                user.Id, user.FullName, user.Active, user.roles,
                permissions = user.Active ? PermissionRegistry.Permissions(user.roles).Order().ToArray() : [],
                delegated = delegations.Select(d => new { d.Permission, d.From, d.BranchId, d.EndsAt }),
                allBranches = branches is null,
                branches = branches ?? [],
                cashboxes,
                conflicts = PermissionRegistry.Conflicts(user.roles),
            });
        }).RequirePermission("access.read");

        g.MapGet("/history", async (Guid? userId, HttpContext ctx, CashDb db) =>
        {
            var ct = ctx.RequestAborted;
            var query = db.AuditEvents.AsNoTracking().Where(a => AccessActions.Contains(a.Action));
            if (userId is { } actor) query = query.Where(a => a.UserId == actor);
            var rows = await query.OrderByDescending(a => a.Id).Take(200)
                .Select(a => new { a.Id, a.Action, a.UserId, a.Entity, a.CreatedAt, a.Result, a.Reason, a.Details }).ToListAsync(ct);
            var ids = rows.Where(r => r.UserId != null).Select(r => r.UserId!.Value).Distinct().ToArray();
            var names = await db.Users.AsNoTracking().Where(u => ids.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, ct);
            return Results.Ok(rows.Select(r => new
            {
                r.Id, r.Action, actor = r.UserId is { } id ? names.GetValueOrDefault(id) : null, r.Entity, r.CreatedAt, r.Result, r.Reason, r.Details,
            }));
        }).RequirePermission("access.audit");

        g.MapGet("/export", async (HttpContext ctx, CashDb db, Audit audit) =>
        {
            var users = await AccessUsers(db, ctx.RequestAborted);
            if (users.Count > 10_000) throw new BusinessException("Экспорт ограничен 10000 строками. Уточните период или фильтр.", 413);
            await audit.Add(ctx.UserId(), "access_exported", "user", null, new { users.Count });
            return Csv.File("access-review.csv", ["Login", "FullName", "Active", "Roles", "TwoFactor", "Conflicts", "ReviewFlags"],
                users.Select(u => new object?[] { u.Login, u.FullName, u.Active ? "yes" : "no", string.Join(", ", u.Roles), u.TwoFactor ? "yes" : "no", string.Join(", ", u.Conflicts.Select(c => $"{c.First}+{c.Second}")), string.Join(", ", u.Flags) }));
        }).RequirePermission("access.export");
    }

    sealed record AccessUser(Guid Id, string Login, string FullName, bool Active, bool TwoFactor, List<string> Roles, RoleConflict[] Conflicts, string[] Flags);

    static async Task<List<AccessUser>> AccessUsers(CashDb db, CancellationToken ct)
    {
        var users = await db.Users.AsNoTracking().OrderBy(u => u.FullName).Take(10_001)
            .Select(u => new { u.Id, u.Login, u.FullName, u.Active, u.TotpEnabled, roles = u.UserRoles.Select(r => r.Role.Code).ToList() }).ToListAsync(ct);
        return users.Select(u =>
        {
            var flags = new List<string>();
            if (!u.Active && u.roles.Count > 0) flags.Add("inactive_with_roles");
            if (u.Active && !u.TotpEnabled && u.roles.Any(r => r is "superadmin" or "admin" or "director" or "cfo" or "chief_accountant" or "treasurer")) flags.Add("privileged_without_2fa");
            if (u.Active && u.roles.Count == 0) flags.Add("no_roles");
            return new AccessUser(u.Id, u.Login, u.FullName, u.Active, u.TotpEnabled, u.roles, PermissionRegistry.Conflicts(u.roles), [.. flags]);
        }).ToList();
    }
}
