using FaizaDistribution.Application;
using FaizaDistribution.Domain;
using FaizaDistribution.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Api;

public sealed record DepartmentInput(string? Code, string? Name, long? ParentId, long? BranchId, bool Active = true);
public sealed record PositionInput(string? Code, string? Title, long DepartmentId, bool Active = true);
public sealed record OrgAssignmentInput(long DepartmentId, long? PositionId, Guid? ManagerId);

public static partial class EnterpriseApi
{
    static void MapOrganization(WebApplication app)
    {
        var g = app.MapGroup("/api/organization");

        g.MapGet("/structure", async (HttpContext ctx, CashDb db) =>
        {
            var ct = ctx.RequestAborted;
            var departments = await db.Departments.AsNoTracking().OrderBy(x => x.Name).ToListAsync(ct);
            var positions = await db.Positions.AsNoTracking().OrderBy(x => x.Title).ToListAsync(ct);
            var branches = await db.Branches.AsNoTracking().OrderBy(x => x.Name).Select(x => new { x.Id, x.Name, x.Active }).ToListAsync(ct);
            var assignments = await db.OrgAssignments.AsNoTracking().ToListAsync(ct);
            // Names and login state only: contacts and personnel data stay in the HR module.
            var people = await db.Users.AsNoTracking().OrderBy(x => x.FullName).Select(x => new { x.Id, x.FullName, x.Active }).ToListAsync(ct);
            return Results.Ok(new
            {
                departments, positions, branches, people,
                assignments = assignments.Select(x => new { x.UserId, x.DepartmentId, x.PositionId, x.ManagerId }),
                canEdit = await PermissionAccess.Can(ctx, db, "organization.create"),
                canAssign = await PermissionAccess.Can(ctx, db, "organization.assign"),
            });
        }).RequirePermission("organization.read");

        g.MapGet("/me", async (HttpContext ctx, CashDb db) =>
        {
            var (me, ct) = (ctx.UserId(), ctx.RequestAborted);
            var mine = await db.OrgAssignments.AsNoTracking().SingleOrDefaultAsync(x => x.UserId == me, ct);
            var department = mine is null ? null : await db.Departments.Where(x => x.Id == mine.DepartmentId).Select(x => x.Name).SingleAsync(ct);
            var position = mine?.PositionId is { } p ? await db.Positions.Where(x => x.Id == p).Select(x => x.Title).SingleAsync(ct) : null;
            var manager = mine?.ManagerId is { } m ? await db.Users.Where(x => x.Id == m).Select(x => x.FullName).SingleAsync(ct) : null;
            var reports = await db.OrgAssignments.Where(x => x.ManagerId == me)
                .Join(db.Users, a => a.UserId, u => u.Id, (_, u) => new { u.Id, u.FullName, u.Active }).ToListAsync(ct);
            return Results.Ok(new { department, position, manager, reports });
        }).RequireAuthorization();

        g.MapPost("/departments", (DepartmentInput x, HttpContext ctx, CashDb db, Audit audit) => SaveDepartment(null, x, ctx, db, audit))
            .RequirePermission("organization.create");
        g.MapPut("/departments/{id:long}", (long id, DepartmentInput x, HttpContext ctx, CashDb db, Audit audit) => SaveDepartment(id, x, ctx, db, audit))
            .RequirePermission("organization.update_draft");

        g.MapPost("/positions", async (PositionInput x, HttpContext ctx, CashDb db, Audit audit) =>
        {
            var ct = ctx.RequestAborted;
            var code = Text(x.Code, 1, 30, "Укажите код (до 30 символов).");
            var title = Text(x.Title, 2, 160, "Укажите название (от 2 до 160 символов).");
            if (!await db.Departments.AnyAsync(d => d.Id == x.DepartmentId && d.Active, ct)) throw new BusinessException("Подразделение не найдено.", 400);
            if (await db.Positions.AnyAsync(p => p.Code == code, ct)) throw new BusinessException("Должность с таким кодом уже есть.", 409);
            var row = new Position { Code = code, Title = title, DepartmentId = x.DepartmentId, Active = x.Active };
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            db.Positions.Add(row);
            await db.SaveChangesAsync(ct);
            await audit.Add(ctx.UserId(), "position_created", "position", row.Id, new { row.Code, row.Title, row.DepartmentId });
            await tx.CommitAsync(ct);
            return Results.Ok(row);
        }).RequirePermission("organization.create");

        g.MapPut("/assignments/{userId:guid}", async (Guid userId, OrgAssignmentInput x, HttpContext ctx, CashDb db, Audit audit) =>
        {
            var ct = ctx.RequestAborted;
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            // One writer at a time: two opposite changes could otherwise create a reporting loop.
            await DistributionApi.Lock(db, "org-structure", ct);
            if (!await db.Users.AnyAsync(u => u.Id == userId, ct)) return Results.NotFound();
            if (!await db.Departments.AnyAsync(d => d.Id == x.DepartmentId && d.Active, ct)) throw new BusinessException("Подразделение не найдено.", 400);
            if (x.PositionId is { } position && !await db.Positions.AnyAsync(p => p.Id == position && p.DepartmentId == x.DepartmentId && p.Active, ct))
                throw new BusinessException("Должность не относится к выбранному подразделению.", 400);
            if (x.ManagerId is { } manager)
            {
                if (!await db.Users.AnyAsync(u => u.Id == manager && u.Active, ct)) throw new BusinessException("Руководитель не найден.", 400);
                var managers = await db.OrgAssignments.AsNoTracking().ToDictionaryAsync(a => a.UserId, a => a.ManagerId, ct);
                if (OrganizationRules.CreatesCycle(userId, (Guid?)manager, managers)) throw new BusinessException("Нельзя создать циклическое подчинение.", 409);
            }
            var row = await db.OrgAssignments.SingleOrDefaultAsync(a => a.UserId == userId, ct);
            var before = row is null ? null : new { row.DepartmentId, row.PositionId, row.ManagerId };
            if (row is null) db.OrgAssignments.Add(row = new OrgAssignment { UserId = userId });
            (row.DepartmentId, row.PositionId, row.ManagerId, row.UpdatedBy, row.UpdatedAt) = (x.DepartmentId, x.PositionId, x.ManagerId, ctx.UserId(), DateTime.UtcNow);
            await db.SaveChangesAsync(ct);
            await audit.Add(ctx.UserId(), "org_assignment_changed", "user", null, new { userId, before, after = new { x.DepartmentId, x.PositionId, x.ManagerId } });
            await tx.CommitAsync(ct);
            return Results.Ok(new { row.UserId, row.DepartmentId, row.PositionId, row.ManagerId });
        }).RequirePermission("organization.assign");
    }

    static async Task<IResult> SaveDepartment(long? id, DepartmentInput x, HttpContext ctx, CashDb db, Audit audit)
    {
        var ct = ctx.RequestAborted;
        var code = Text(x.Code, 1, 30, "Укажите код (до 30 символов).");
        var name = Text(x.Name, 2, 160, "Укажите название (от 2 до 160 символов).");
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await DistributionApi.Lock(db, "org-structure", ct);
        var row = id is null ? new Department() : await db.Departments.SingleOrDefaultAsync(d => d.Id == id, ct);
        if (row is null) return Results.NotFound();
        if (await db.Departments.AnyAsync(d => d.Code == code && d.Id != row.Id, ct)) throw new BusinessException("Подразделение с таким кодом уже есть.", 409);
        if (x.BranchId is { } branch && !await db.Branches.AnyAsync(b => b.Id == branch, ct)) throw new BusinessException("Филиал не найден.", 400);
        if (x.ParentId is { } parent)
        {
            var parents = await db.Departments.AsNoTracking().ToDictionaryAsync(d => d.Id, d => d.ParentId, ct);
            if (!parents.ContainsKey(parent)) throw new BusinessException("Вышестоящее подразделение не найдено.", 400);
            if (id is not null && OrganizationRules.CreatesCycle(row.Id, (long?)parent, parents)) throw new BusinessException("Нельзя создать циклическое подчинение.", 409);
        }
        (row.Code, row.Name, row.ParentId, row.BranchId, row.Active) = (code, name, x.ParentId, x.BranchId, x.Active);
        if (id is null) db.Departments.Add(row);
        await db.SaveChangesAsync(ct);
        await audit.Add(ctx.UserId(), id is null ? "department_created" : "department_updated", "department", row.Id, new { row.Code, row.Name, row.ParentId, row.BranchId, row.Active });
        await tx.CommitAsync(ct);
        return Results.Ok(row);
    }
}
