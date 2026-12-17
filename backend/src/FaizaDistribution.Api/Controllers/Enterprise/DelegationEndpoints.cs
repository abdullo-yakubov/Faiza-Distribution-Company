using FaizaDistribution.Application;
using FaizaDistribution.Domain;
using FaizaDistribution.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Api;

public sealed record DelegationInput(Guid ToUserId, string? Permission, long? BranchId, DateTime StartsAt, DateTime EndsAt, string? Reason);

public static partial class EnterpriseApi
{
    static void MapDelegations(WebApplication app)
    {
        var g = app.MapGroup("/api/delegations");

        g.MapGet("", async (HttpContext ctx, CashDb db) =>
        {
            var (me, ct) = (ctx.UserId(), ctx.RequestAborted);
            var all = await PermissionAccess.Can(ctx, db, "access.read");
            var rows = await db.Delegations.AsNoTracking().Where(d => all || d.FromUserId == me || d.ToUserId == me)
                .OrderByDescending(d => d.Id).Take(200).ToListAsync(ct);
            var ids = rows.SelectMany(d => new[] { d.FromUserId, d.ToUserId }).Distinct().ToArray();
            var names = await db.Users.AsNoTracking().Where(u => ids.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, ct);
            var now = DateTime.UtcNow;
            var revokeAny = await PermissionAccess.Can(ctx, db, "access.assign");
            return Results.Ok(rows.Select(d => new
            {
                d.Id, d.FromUserId, from = names.GetValueOrDefault(d.FromUserId), d.ToUserId, to = names.GetValueOrDefault(d.ToUserId),
                d.Permission, d.BranchId, d.StartsAt, d.EndsAt, d.Reason,
                status = d.RevokedAt != null ? "revoked" : d.EndsAt <= now ? "expired" : d.StartsAt > now ? "scheduled" : "active",
                canRevoke = d.RevokedAt == null && d.EndsAt > now && (d.FromUserId == me || revokeAny),
            }));
        }).RequireAuthorization();

        g.MapGet("/options", async (HttpContext ctx, CashDb db) =>
        {
            var me = ctx.UserId();
            var roles = ctx.User.RoleCodes();
            var permissions = PermissionRegistry.Allows(roles, "approvals.delegate")
                ? PermissionRegistry.Permissions(roles).Where(PermissionRegistry.Delegable).Order().ToArray()
                : [];
            var people = permissions.Length == 0 ? [] : await db.Users.AsNoTracking().Where(u => u.Active && u.Id != me)
                .OrderBy(u => u.FullName).Select(u => new { u.Id, u.FullName }).ToListAsync(ctx.RequestAborted);
            return Results.Ok(new { permissions, people });
        }).RequireAuthorization();

        // Only own rights can be delegated and a received delegation cannot be passed on: roles are checked, not grants.
        g.MapPost("", async (DelegationInput x, HttpContext ctx, CashDb db, Audit audit) =>
        {
            var (me, ct) = (ctx.UserId(), ctx.RequestAborted);
            var roles = ctx.User.RoleCodes();
            if (!PermissionRegistry.Allows(roles, "approvals.delegate")) return Results.Problem("Недостаточно прав для этого действия.", statusCode: 403);
            var starts = x.StartsAt.ToUniversalTime();
            var ends = x.EndsAt.ToUniversalTime();
            if (OrganizationRules.ValidateDelegation(me, x.ToUserId, x.Permission, roles, starts, ends, x.Reason, DateTime.UtcNow) is { } error)
                throw new BusinessException(error, 400);
            var target = await db.Users.AsNoTracking().Where(u => u.Id == x.ToUserId && u.Active)
                .Select(u => new { roles = u.UserRoles.Select(r => r.Role.Code).ToList() }).SingleOrDefaultAsync(ct)
                ?? throw new BusinessException("Получатель не найден.", 400);
            var readOnly = target.roles.Contains("auditor") && !target.roles.Any(r => r is "director" or "cfo");
            if (!x.Permission!.EndsWith(".read", StringComparison.Ordinal) && (readOnly || target.roles.All(r => r == ErpRoles.Driver)))
                throw new BusinessException("Этому сотруднику нельзя передать право принимать решения.", 409);
            if (x.BranchId is { } branch)
            {
                var own = await PermissionAccess.BranchesOf(db, me, roles, ct);
                if (!await db.Branches.AnyAsync(b => b.Id == branch, ct) || own is not null && !own.Contains(branch))
                    throw new BusinessException("Филиал вне вашей области доступа.", 403);
            }
            var row = new Delegation { FromUserId = me, ToUserId = x.ToUserId, Permission = x.Permission, BranchId = x.BranchId, StartsAt = starts, EndsAt = ends, Reason = x.Reason!.Trim() };
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            db.Delegations.Add(row);
            await db.SaveChangesAsync(ct);
            await audit.Add(me, "delegation_created", "delegation", row.Id, new { row.ToUserId, row.Permission, row.BranchId, row.StartsAt, row.EndsAt }, new AuditScope(BranchId: row.BranchId, Reason: row.Reason));
            await tx.CommitAsync(ct);
            return Results.Created($"/api/delegations/{row.Id}", new { row.Id });
        }).RequireAuthorization();

        g.MapPost("/{id:long}/revoke", async (long id, HttpContext ctx, CashDb db, Audit audit) =>
        {
            var (me, ct) = (ctx.UserId(), ctx.RequestAborted);
            var row = await db.Delegations.SingleOrDefaultAsync(d => d.Id == id, ct);
            // Foreign records look absent so that identifiers cannot be probed.
            if (row is null || row.FromUserId != me && !await PermissionAccess.Can(ctx, db, "access.assign")) return Results.NotFound();
            if (row.RevokedAt is not null) return Results.NoContent();
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            (row.RevokedAt, row.RevokedBy) = (DateTime.UtcNow, me);
            await db.SaveChangesAsync(ct);
            await audit.Add(me, "delegation_revoked", "delegation", row.Id, new { row.ToUserId, row.Permission });
            await tx.CommitAsync(ct);
            return Results.NoContent();
        }).RequireAuthorization();
    }
}
