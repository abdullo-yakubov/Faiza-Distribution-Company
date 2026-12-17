using FaizaDistribution.Application;
using FaizaDistribution.Domain;
using FaizaDistribution.Infrastructure;
using FaizaDistribution.Infrastructure.Services.Distribution;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Api;

public sealed record PurchaseRequestInput(long BranchId, string? Title, string? Justification, decimal Amount, long? SupplierId, DateOnly? NeededBy, Guid RequestKey);
public sealed record PurchaseDecisionInput(int ExpectedVersion, string? Note);
public sealed record PurchaseRequestOrderInput(long? SupplierId, long WarehouseId, DateOnly OrderDate, DateOnly? ExpectedDate, string? Note, List<PurchaseOrderLineInput> Lines, Guid RequestKey);

public static partial class EnterpriseApi
{
    static void MapPurchaseRequests(WebApplication app)
    {
        var g = app.MapGroup("/api/procurement/requests");

        g.MapGet("", async (string? status, HttpContext ctx, CashDb db) =>
        {
            var (me, ct) = (ctx.UserId(), ctx.RequestAborted);
            var branches = await PermissionAccess.Branches(ctx, db, "procurement.read");
            var decideIn = await PermissionAccess.Branches(ctx, db, "procurement.approve");
            var canDecide = await PermissionAccess.Can(ctx, db, "procurement.approve");
            var query = db.PurchaseRequests.AsNoTracking().Where(x => x.CreatedBy == me || branches == null || branches.Contains(x.BranchId));
            // A delegate has no own procurement.read right but must see what is waiting for the decision.
            if (!await PermissionAccess.Can(ctx, db, "procurement.read"))
            {
                if (!canDecide) return Results.Problem("Недостаточно прав для этого действия.", statusCode: 403);
                query = db.PurchaseRequests.AsNoTracking().Where(x => decideIn == null || decideIn.Contains(x.BranchId));
            }
            if (!string.IsNullOrWhiteSpace(status)) query = query.Where(x => x.Status == status);
            var rows = await query.OrderBy(x => x.Status == "pending" ? 0 : 1).ThenByDescending(x => x.Id).Take(500).ToListAsync(ct);
            var userIds = rows.Select(x => x.CreatedBy).Concat(rows.Where(x => x.DecidedBy != null).Select(x => x.DecidedBy!.Value)).Distinct().ToArray();
            var names = await db.Users.AsNoTracking().Where(u => userIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, ct);
            var branchNames = await db.Branches.AsNoTracking().ToDictionaryAsync(x => x.Id, x => x.Name, ct);
            return Results.Ok(new
            {
                canCreate = await PermissionAccess.Can(ctx, db, "procurement.create"),
                items = rows.Select(x => new
                {
                    x.Id, x.Number, x.BranchId, branch = branchNames.GetValueOrDefault(x.BranchId), x.Title, x.Justification, x.Amount, x.SupplierId, x.NeededBy,
                    x.Status, x.Version, x.CreatedAt, author = names.GetValueOrDefault(x.CreatedBy),
                    decidedBy = x.DecidedBy is { } d ? names.GetValueOrDefault(d) : null, x.DecidedAt, x.DecisionNote,
                    mine = x.CreatedBy == me,
                    canDecide = canDecide && x.Status == "pending" && x.CreatedBy != me && (decideIn == null || decideIn.Contains(x.BranchId)),
                }),
            });
        }).RequireAuthorization();

        g.MapPost("", async (PurchaseRequestInput x, HttpContext ctx, CashDb db, Audit audit) =>
        {
            var (me, ct) = (ctx.UserId(), ctx.RequestAborted);
            if (x.RequestKey == Guid.Empty) throw new BusinessException("Не указан ключ запроса.", 400);
            var title = Text(x.Title, 3, 200, "Укажите название (от 3 до 200 символов).");
            var justification = string.IsNullOrWhiteSpace(x.Justification) ? null : Text(x.Justification, 1, 1000, "Обоснование не длиннее 1000 символов.");
            if (!Money.IsValid(x.Amount)) throw new BusinessException("Проверьте сумму.", 400);
            var branches = await PermissionAccess.Branches(ctx, db, "procurement.create");
            if (branches is not null && !branches.Contains(x.BranchId)) return Results.Problem("Филиал вне вашей области доступа.", statusCode: 403);

            var existing = await db.PurchaseRequests.AsNoTracking().SingleOrDefaultAsync(r => r.CreatedBy == me && r.RequestKey == x.RequestKey, ct);
            if (existing is not null)
                return existing.BranchId == x.BranchId && existing.Title == title && existing.Amount == x.Amount && existing.SupplierId == x.SupplierId && existing.NeededBy == x.NeededBy && existing.Justification == justification
                    ? Results.Ok(new { existing.Id, existing.Number, existing.Status, existing.Version })
                    : Results.Problem("Этот ключ запроса уже использован для другой заявки.", statusCode: 409);

            if (!await db.Branches.AnyAsync(b => b.Id == x.BranchId && b.Active, ct)) throw new BusinessException("Филиал не найден.", 400);
            if (x.SupplierId is { } supplier && !await db.Counterparties.AnyAsync(c => c.Id == supplier && c.Active, ct)) throw new BusinessException("Поставщик не найден.", 400);
            if (x.NeededBy is { } needed && needed < Local.Today) throw new BusinessException("Срок не может быть в прошлом.", 400);
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            var row = new PurchaseRequest
            {
                Number = $"PRQ-{Local.Today.Year}-{await Numbers.Next(db, "purchase_request", Local.Today.Year, ct):D6}",
                BranchId = x.BranchId, Title = title, Justification = justification, Amount = x.Amount, SupplierId = x.SupplierId, NeededBy = x.NeededBy, CreatedBy = me, RequestKey = x.RequestKey,
            };
            db.PurchaseRequests.Add(row);
            await db.SaveChangesAsync(ct);
            await audit.Add(me, "purchase_request_created", "purchase_request", row.Id, new { row.Number, row.Amount }, new AuditScope(BranchId: row.BranchId));
            await tx.CommitAsync(ct);
            return Results.Created($"/api/procurement/requests/{row.Id}", new { row.Id, row.Number, row.Status, row.Version });
        }).RequirePermission("procurement.create");

        // AUD-06: an order is placed from an approved request; the amount is capped and one request gives one order.
        g.MapPost("/{id:long}/order", async (long id, PurchaseRequestOrderInput x, HttpContext ctx, CashDb db, ProcurementService procurement) =>
        {
            var request = await db.PurchaseRequests.AsNoTracking().SingleOrDefaultAsync(r => r.Id == id, ctx.RequestAborted);
            var branches = await PermissionAccess.Branches(ctx, db, "procurement.create");
            if (request is null || branches is not null && !branches.Contains(request.BranchId)) return Results.NotFound();
            var supplier = x.SupplierId ?? request.SupplierId ?? throw new BusinessException("Укажите поставщика.", 400);
            var (order, created) = await procurement.Create(new PurchaseOrderInput(supplier, x.WarehouseId, x.OrderDate, x.ExpectedDate, x.Note, x.Lines, x.RequestKey, id), ctx.UserId(), branches, ctx.RequestAborted);
            return created ? Results.Created($"/api/distribution/purchase-orders/{order.Id}", ProcurementService.View(order)) : Results.Ok(ProcurementService.View(order));
        }).RequirePermission("procurement.create");

        g.MapPost("/{id:long}/{action:regex(^(submit|approve|reject|cancel)$)}", async (long id, string action, PurchaseDecisionInput x, HttpContext ctx, CashDb db, Audit audit) =>
        {
            var (me, ct) = (ctx.UserId(), ctx.RequestAborted);
            var deciding = action is "approve" or "reject";
            if (deciding && !await PermissionAccess.Can(ctx, db, "procurement.approve")) return Results.Problem("Недостаточно прав для этого действия.", statusCode: 403);
            var row = await db.PurchaseRequests.SingleOrDefaultAsync(r => r.Id == id, ct);
            if (row is null) return Results.NotFound();
            if (deciding)
            {
                var branches = await PermissionAccess.Branches(ctx, db, "procurement.approve");
                if (branches is not null && !branches.Contains(row.BranchId)) return Results.NotFound();
                if (row.CreatedBy == me) return Results.Problem("Нельзя согласовать собственную заявку.", statusCode: 403);
            }
            else if (row.CreatedBy != me) return Results.NotFound();

            if (row.Version != x.ExpectedVersion) throw new BusinessException("Заявка уже изменена. Обновите список.", 409);
            var allowed = action switch { "submit" => row.Status == "draft", "cancel" => row.Status is "draft" or "pending", _ => row.Status == "pending" };
            if (!allowed) throw new BusinessException("Действие недоступно в текущем статусе заявки.", 409);
            var note = string.IsNullOrWhiteSpace(x.Note) ? null : Text(x.Note, 1, 500, "Комментарий не длиннее 500 символов.");
            if (action == "reject" && note is null) throw new BusinessException("Укажите причину отклонения.", 400);

            if (action == "approve") row.DelegatedFrom = await ApprovingAuthority(ctx, db, row);
            row.Status = action switch { "submit" => "pending", "approve" => "approved", "reject" => "rejected", _ => "cancelled" };
            if (deciding) (row.DecidedBy, row.DecidedAt, row.DecisionNote) = (me, DateTime.UtcNow, note);
            row.Version++;
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateConcurrencyException) { throw new BusinessException("Заявка уже изменена. Обновите список.", 409); }
            await audit.Add(me, "purchase_request_" + row.Status, "purchase_request", row.Id, new { row.Number, row.Amount, row.DelegatedFrom }, new AuditScope(BranchId: row.BranchId, Reason: note));
            await tx.CommitAsync(ct);
            return Results.Ok(new { row.Id, row.Number, row.Status, row.Version });
        }).RequireAuthorization();
    }

    /// <summary>
    /// Finds whose limit covers the amount: the approver or a delegator. Returns the delegator id when the
    /// delegation was needed. Without a configured limit the request is refused.
    /// </summary>
    static async Task<Guid?> ApprovingAuthority(HttpContext ctx, CashDb db, PurchaseRequest row)
    {
        var (me, ct) = (ctx.UserId(), ctx.RequestAborted);
        var rules = await db.ApprovalLimits.AsNoTracking().Where(l => l.Active && l.Kind == ApprovalPolicyRules.Authority)
            .Select(l => new ApprovalLimitRule(l.Kind, l.Scope, l.Role, l.UserId, l.BranchId, l.CategoryId, l.Threshold, l.Levels)).ToListAsync(ct);
        var roles = ctx.User.RoleCodes();
        if (PermissionRegistry.Allows(roles, "procurement.approve"))
        {
            var own = await PermissionAccess.BranchesOf(db, me, roles, ct);
            if ((own is null || own.Contains(row.BranchId)) && PurchaseApprovalRules.Covers(rules, new(me, roles), row.Amount)) return null;
        }
        foreach (var d in await PermissionAccess.Delegations(db, me, ct))
        {
            // The delegator cannot approve own request through somebody else.
            if (d.Permission != "procurement.approve" || d.FromUserId == row.CreatedBy || d.BranchId is { } b && b != row.BranchId) continue;
            var theirs = await PermissionAccess.BranchesOf(db, d.FromUserId, d.FromRoles, ct);
            if ((theirs is null || theirs.Contains(row.BranchId)) && PurchaseApprovalRules.Covers(rules, new(d.FromUserId, d.FromRoles), row.Amount)) return d.FromUserId;
        }
        throw new BusinessException("Лимит согласования не настроен или сумма превышает ваш лимит.", 403);
    }
}
