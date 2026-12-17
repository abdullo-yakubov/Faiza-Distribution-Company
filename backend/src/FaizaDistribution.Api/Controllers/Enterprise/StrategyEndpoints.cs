using FaizaDistribution.Application;
using FaizaDistribution.Domain;
using FaizaDistribution.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Api;

public sealed record ObjectiveInput(string? Title, string? Level, long? DepartmentId, Guid OwnerUserId, string? Unit, decimal Target, DateOnly DueDate);
public sealed record ObjectiveProgressInput(decimal Current, string? Status);

public static partial class EnterpriseApi
{
    static void MapStrategy(WebApplication app)
    {
        var g = app.MapGroup("/api/strategy");

        g.MapGet("/objectives", async (HttpContext ctx, CashDb db) =>
        {
            var (me, ct) = (ctx.UserId(), ctx.RequestAborted);
            var query = await VisibleObjectives(ctx, db);
            var rows = await query.OrderBy(x => x.Status == "active" ? 0 : 1).ThenBy(x => x.DueDate).Take(500).ToListAsync(ct);
            var ownerIds = rows.Select(x => x.OwnerUserId).Distinct().ToArray();
            var owners = await db.Users.AsNoTracking().Where(u => ownerIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, ct);
            var departments = await db.Departments.AsNoTracking().ToDictionaryAsync(x => x.Id, x => x.Name, ct);
            var canCreate = await PermissionAccess.Can(ctx, db, "strategy.create");
            var canUpdate = await PermissionAccess.Can(ctx, db, "strategy.update_draft");
            return Results.Ok(new
            {
                canCreate,
                items = rows.Select(x => new
                {
                    x.Id, x.Title, x.Level, x.DepartmentId, department = x.DepartmentId is { } d ? departments.GetValueOrDefault(d) : null,
                    x.OwnerUserId, owner = owners.GetValueOrDefault(x.OwnerUserId), x.Unit, x.Target, x.Current, x.DueDate, x.Status,
                    progress = (int)Math.Min(100, Math.Floor(x.Current / x.Target * 100)),
                    overdue = x.Status == "active" && x.DueDate < Local.Today,
                    canUpdate = x.Status == "active" && (canUpdate || x.OwnerUserId == me),
                }),
            });
        }).RequirePermission("strategy.read");

        g.MapPost("/objectives", async (ObjectiveInput x, HttpContext ctx, CashDb db, Audit audit) =>
        {
            var ct = ctx.RequestAborted;
            var title = Text(x.Title, 3, 200, "Укажите название (от 3 до 200 символов).");
            var unit = Text(x.Unit, 1, 20, "Укажите единицу измерения.");
            if (x.Level is not ("company" or "department")) throw new BusinessException("Уровень цели: компания или подразделение.", 400);
            if (x.Level == "department" && (x.DepartmentId is null || !await db.Departments.AnyAsync(d => d.Id == x.DepartmentId && d.Active, ct)))
                throw new BusinessException("Подразделение не найдено.", 400);
            // Company objectives are set by people who see the whole company.
            if (x.Level == "company" && !ctx.User.SeesAllBranches()) return Results.Problem("Цели компании задаёт руководство.", statusCode: 403);
            if (x.Level == "department" && !ctx.User.SeesAllBranches()
                && !await db.OrgAssignments.AnyAsync(a => a.UserId == ctx.UserId() && a.DepartmentId == x.DepartmentId, ct))
                return Results.Problem("Цели чужого подразделения задавать нельзя.", statusCode: 403);
            if (!Money.IsValid(x.Target)) throw new BusinessException("Проверьте целевое значение.", 400);
            if (x.DueDate < Local.Today) throw new BusinessException("Срок не может быть в прошлом.", 400);
            if (!await db.Users.AnyAsync(u => u.Id == x.OwnerUserId && u.Active, ct)) throw new BusinessException("Ответственный не найден.", 400);
            var row = new Objective { Title = title, Level = x.Level, DepartmentId = x.Level == "department" ? x.DepartmentId : null, OwnerUserId = x.OwnerUserId, Unit = unit, Target = x.Target, DueDate = x.DueDate, CreatedBy = ctx.UserId() };
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            db.Objectives.Add(row);
            await db.SaveChangesAsync(ct);
            await audit.Add(ctx.UserId(), "objective_created", "objective", row.Id, new { row.Title, row.Level, row.Target, row.Unit, row.DueDate, row.OwnerUserId });
            await tx.CommitAsync(ct);
            return Results.Created($"/api/strategy/objectives/{row.Id}", new { row.Id });
        }).RequirePermission("strategy.create");

        g.MapPost("/objectives/{id:long}/progress", async (long id, ObjectiveProgressInput x, HttpContext ctx, CashDb db, Audit audit) =>
        {
            var (me, ct) = (ctx.UserId(), ctx.RequestAborted);
            var row = await (await VisibleObjectives(ctx, db)).Where(o => o.Id == id).Select(o => o.Id).AnyAsync(ct)
                ? await db.Objectives.SingleAsync(o => o.Id == id, ct) : null;
            if (row is null) return Results.NotFound();
            if (row.OwnerUserId != me && !await PermissionAccess.Can(ctx, db, "strategy.update_draft")) return Results.Problem("Недостаточно прав для этого действия.", statusCode: 403);
            if (row.Status != "active") throw new BusinessException("Закрытую цель изменить нельзя.", 409);
            if (!Money.IsValidBalance(x.Current)) throw new BusinessException("Проверьте текущее значение.", 400);
            var status = x.Status ?? "active";
            if (status is not ("active" or "achieved" or "cancelled")) throw new BusinessException("Некорректный статус.", 400);
            if (status == "achieved" && x.Current < row.Target) throw new BusinessException("Цель ещё не достигнута.", 409);
            if (status == "cancelled" && !await PermissionAccess.Can(ctx, db, "strategy.update_draft")) return Results.Problem("Недостаточно прав для этого действия.", statusCode: 403);
            var before = new { row.Current, row.Status };
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            (row.Current, row.Status, row.UpdatedAt) = (x.Current, status, DateTime.UtcNow);
            await db.SaveChangesAsync(ct);
            await audit.Add(me, "objective_updated", "objective", row.Id, new { before, after = new { row.Current, row.Status } });
            await tx.CommitAsync(ct);
            return Results.NoContent();
        }).RequirePermission("strategy.read");
    }

    /// <summary>Everyone sees company objectives; department objectives are limited to the own department and owner.</summary>
    static async Task<IQueryable<Objective>> VisibleObjectives(HttpContext ctx, CashDb db)
    {
        var me = ctx.UserId();
        if (ctx.User.SeesAllBranches()) return db.Objectives.AsNoTracking();
        var department = await db.OrgAssignments.Where(a => a.UserId == me).Select(a => (long?)a.DepartmentId).SingleOrDefaultAsync(ctx.RequestAborted);
        return db.Objectives.AsNoTracking().Where(o => o.Level == "company" || o.OwnerUserId == me || department != null && o.DepartmentId == department);
    }
}
