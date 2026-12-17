using System.Security.Claims;
using FaizaDistribution.Application;
using FaizaDistribution.Domain;
using FaizaDistribution.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Api;

/// <summary>A delegation that is in force now and whose author still holds the delegated right.</summary>
public sealed record ActiveDelegation(long Id, Guid FromUserId, string From, string Permission, long? BranchId, DateTime EndsAt, string[] FromRoles);

/// <summary>
/// Server-side permission checks of the V1.0.1 endpoints. Effective rights are the grants of the user's roles
/// plus delegations in force; both are read per request, so revocation and expiry apply immediately.
/// </summary>
public static class PermissionAccess
{
    public static string[] RoleCodes(this ClaimsPrincipal user) => user.FindAll(ClaimTypes.Role).Select(x => x.Value).ToArray();

    public static async Task<List<ActiveDelegation>> Delegations(CashDb db, Guid userId, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var rows = await (from d in db.Delegations.AsNoTracking()
                          join u in db.Users on d.FromUserId equals u.Id
                          where d.ToUserId == userId && d.RevokedAt == null && d.StartsAt <= now && d.EndsAt > now && u.Active
                          select new { d, u.FullName, roles = u.UserRoles.Select(r => r.Role.Code).ToList() }).ToListAsync(ct);
        return rows.Where(x => PermissionRegistry.Allows(x.roles, x.d.Permission))
            .Select(x => new ActiveDelegation(x.d.Id, x.d.FromUserId, x.FullName, x.d.Permission, x.d.BranchId, x.d.EndsAt, [.. x.roles])).ToList();
    }

    public static async Task<bool> Can(HttpContext ctx, CashDb db, string permission) =>
        PermissionRegistry.Allows(ctx.User.RoleCodes(), permission)
        || (await Delegations(db, ctx.UserId(), ctx.RequestAborted)).Any(x => x.Permission == permission);

    public static RouteHandlerBuilder RequirePermission(this RouteHandlerBuilder builder, string permission) =>
        builder.RequireAuthorization().AddEndpointFilter(async (context, next) =>
        {
            var http = context.HttpContext;
            return await Can(http, http.RequestServices.GetRequiredService<CashDb>(), permission)
                ? await next(context)
                : Results.Problem("Недостаточно прав для этого действия.", statusCode: 403);
        });

    /// <summary>Branches where the permission applies for the current user; null means every branch.</summary>
    public static async Task<long[]?> Branches(HttpContext ctx, CashDb db, string permission)
    {
        var access = ctx.RequestServices.GetRequiredService<ICashboxAccess>();
        var ct = ctx.RequestAborted;
        var result = new HashSet<long>();
        if (PermissionRegistry.Allows(ctx.User.RoleCodes(), permission))
        {
            // Scope comes only from the roles that grant this permission, not from unrelated roles of the user.
            var granting = ctx.User.RoleCodes().Where(r => PermissionRegistry.Allows([r], permission)).ToArray();
            if (granting.Any(r => r is "admin" or "director" or "cfo" or "treasurer")) return null;
            var boxes = await access.AllowedCashboxes(ctx.UserId(), ct);
            var own = await db.Cashboxes.Where(x => boxes.Contains(x.Id)).Select(x => x.BranchId).Distinct().ToArrayAsync(ct);
            result.UnionWith(own);
        }
        foreach (var delegation in (await Delegations(db, ctx.UserId(), ct)).Where(x => x.Permission == permission))
        {
            // A delegate never gets a wider scope than the delegator has today.
            var theirs = await BranchesOf(db, delegation.FromUserId, delegation.FromRoles, ct);
            if (delegation.BranchId is { } one)
            {
                if (theirs is null || theirs.Contains(one)) result.Add(one);
            }
            else if (theirs is null) return null;
            else result.UnionWith(theirs);
        }
        return [.. result];
    }

    public static async Task<long[]?> BranchesOf(CashDb db, Guid userId, IReadOnlyCollection<string> roles, CancellationToken ct)
    {
        if (roles.Any(r => r is "admin" or "director" or "cfo" or "treasurer")) return null;
        return await db.CashAccess.Where(a => a.UserId == userId)
            .Join(db.Cashboxes, a => a.CashboxId, c => c.Id, (_, c) => c.BranchId).Distinct().ToArrayAsync(ct);
    }
}
