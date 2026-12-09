using System.Globalization;
using FaizaDistribution.Application;
using FaizaDistribution.Domain;
using FaizaDistribution.Infrastructure;
using FaizaDistribution.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Rules = FaizaDistribution.Application.NotificationRules;

namespace FaizaDistribution.Api;

public static partial class ApiEndpoints
{
    sealed record NoticeItem(string Id, string Kind, string Severity, string Title, string Text, DateTime CreatedAt, string Link)
    {
        // code и message сохранены для совместимости со старым форматом ответа.
        public string Code => Kind;
        public string Message => Text;
    }

    static NoticeItem Notice(string kind, object key, string title, string text, DateTime createdAt, string link) =>
        new(Rules.Id(kind, key), kind, Rules.Severity(kind), title, text, DateTime.SpecifyKind(createdAt, DateTimeKind.Utc), link);

    /// <summary>
    /// Уведомления сотрудника из существующих данных (без новых таблиц). Каждый запрос ограничен 50 строками и
    /// фильтруется по кассам, филиалам и ролям сотрудника; согласующий не видит собственные документы.
    /// </summary>
    static async Task<IResult> NotificationList(HttpContext ctx, CashDb db, ICashboxAccess access, BackupService backups, FaizaDistribution.Infrastructure.Automation.AutomationState automation)
    {
        var ct = ctx.RequestAborted;
        var me = ctx.UserId();
        var now = DateTime.UtcNow;
        var today = Local.Today;
        var allowed = await access.AllowedCashboxes(me, ct);
        var branches = await BranchScope.Allowed(ctx, db, access);
        var items = new List<NoticeItem>();
        var take = Rules.MaxPerKind;
        var inv = CultureInfo.InvariantCulture;
        bool Is(params string[] roles) => roles.Any(ctx.User.IsInRole);
        var approver = Is(Accountant, Manager);

        // Документы на согласование: только по доступным кассам, не собственные и не согласованные мной на предыдущем уровне.
        if (approver)
        {
            var pending = await db.Operations.AsNoTracking()
                .Where(o => o.Status == ApprovalRules.Pending && allowed.Contains(o.CashboxId) && o.CreatedBy != me
                    && !db.Approvals.Any(a => a.OperationId == o.Id && a.ActorId == me && a.Action == "approved_level"))
                .OrderBy(o => o.SubmittedAt ?? o.CreatedAt).Take(take)
                .Select(o => new { o.Id, o.DocumentNumber, o.Amount, o.Description, At = o.SubmittedAt ?? o.CreatedAt }).ToListAsync(ct);
            items.AddRange(pending.Select(o => Notice(Rules.ApprovalPending, o.Id, "Документ ждёт вашего согласования",
                $"{o.DocumentNumber ?? "№ " + o.Id}: {o.Amount.ToString("0.00", inv)} {o.Description}".Trim(), o.At, "#/approvals?tab=pending_approval")));
        }

        // Переводы между кассами, ожидающие согласования: чужие, по обеим кассам доступным сотруднику, ещё не согласованные им.
        if (Is(Admin, Accountant))
        {
            var transfersPending = await db.Transfers.AsNoTracking()
                .Where(t => t.Status == TransferApprovalRules.Pending && t.RequiredApprovals > 0 && t.CreatedBy != me && allowed.Contains(t.SourceCashboxId) && allowed.Contains(t.TargetCashboxId)
                    && !db.TransferDecisions.Any(d => d.TransferId == t.Id && d.ActorId == me && (d.Action == "approved" || d.Action == "approved_level")))
                .OrderBy(t => t.CreatedAt).Take(take).Select(t => new { t.Id, t.Number, t.Amount, t.CreatedAt }).ToListAsync(ct);
            items.AddRange(transfersPending.Select(t => Notice(Rules.ApprovalPending, "transfer-" + t.Id, "Документ ждёт вашего согласования",
                $"Перевод {t.Number ?? "№ " + t.Id}: {t.Amount.ToString("0.00", inv)}", t.CreatedAt, "#/transfers")));
        }

        // Деньги в пути в мои кассы (кроме отправленных мной).
        var transits = await db.CashTransits.AsNoTracking()
            .Where(t => t.Status == TransitRules.InTransit && t.TargetCashboxId != null && allowed.Contains(t.TargetCashboxId.Value) && t.CreatedBy != me)
            .OrderBy(t => t.CreatedAt).Take(take).Select(t => new { t.Id, t.Number, t.Amount, t.CreatedAt }).ToListAsync(ct);
        items.AddRange(transits.Select(t => Notice(Rules.TransitIncoming, t.Id, "Деньги в пути в вашу кассу", $"{t.Number}: {t.Amount.ToString("0.00", inv)}", t.CreatedAt, "#/transfers")));

        // Расхождения закрытых смен, ожидающие решения; решает бухгалтер или руководитель, не закрывший смену.
        if (approver)
        {
            var pendingShifts = await db.Shifts.AsNoTracking()
                .Where(s => s.DifferenceStatus == "pending" && allowed.Contains(s.CashboxId) && s.ClosedBy != me)
                .OrderBy(s => s.ClosedAt).Take(take).Select(s => new { s.Id, s.Number, s.ClosingDifference, s.ClosedAt, s.OpenedAt }).ToListAsync(ct);
            items.AddRange(pendingShifts.Select(s => Notice(Rules.ShiftDifferencePending, s.Id, "Расхождение смены ждёт решения",
                $"Смена {s.Number ?? "#" + s.Id}: расхождение {(s.ClosingDifference ?? 0).ToString("0.00", inv)}.", s.ClosedAt ?? s.OpenedAt, "#/shifts")));
        }

        // Смены моих касс, открытые после 18:00 по Душанбе (или за прошедший день).
        var open = await db.Shifts.AsNoTracking().Where(s => s.Status == "open" && allowed.Contains(s.CashboxId))
            .OrderBy(s => s.Date).Take(take).Select(s => new { s.Id, s.Number, s.Date, s.OpenedAt, s.CashboxId }).ToListAsync(ct);
        items.AddRange(open.Where(s => Rules.ShiftOpenTooLong(s.Date, now)).Select(s => Notice(Rules.ShiftOpenLate, s.Id, "Смена не закрыта",
            $"Смена {s.Number ?? "#" + s.Id} от {s.Date:dd.MM.yyyy} всё ещё открыта.", s.OpenedAt, "#/shifts")));

        // Остаток кассы выше лимита.
        var limited = await db.Cashboxes.AsNoTracking().Where(x => allowed.Contains(x.Id) && x.Active && x.BalanceLimit != null).OrderBy(x => x.Id).Take(take).ToListAsync(ct);
        if (limited.Count > 0)
        {
            var balances = await ctx.RequestServices.GetRequiredService<IBalanceService>().AtAsync(limited.Select(x => x.Id).ToArray(), today, ct);
            items.AddRange(limited.Where(b => balances[b.Id] > b.BalanceLimit).Select(b => Notice(Rules.CashLimit, b.Id, "Превышен лимит кассы",
                $"Касса {b.Code} превысила лимит остатка.", now, "#/cashboxes")));
        }

        // Просроченные задолженности своего филиала (и организации в целом).
        if (Is(Admin, Accountant, Manager, Auditor))
        {
            var overdue = await db.Settlements.AsNoTracking().Visible(branches).Outstanding().Where(x => x.DueDate < today)
                .OrderBy(x => x.DueDate).Take(take).Select(x => new { x.Id, x.DueDate, Left = x.TotalAmount - x.PaidAmount }).ToListAsync(ct);
            items.AddRange(overdue.Select(x => Notice(Rules.OverdueSettlement, x.Id, "Просроченная задолженность",
                $"Срок {x.DueDate:dd.MM.yyyy}, остаток {x.Left.ToString("0.00", inv)}.", x.DueDate.ToDateTime(TimeOnly.MinValue), "#/debts")));
        }

        // Склад: сроки годности и минимальные остатки в доступных филиалах.
        if (Is(DistributionApi.StockReaders.Split(',')))
        {
            var warehouses = branches is null ? db.Set<Warehouse>().AsNoTracking() : db.Set<Warehouse>().AsNoTracking().Where(w => branches.Contains(w.BranchId));
            var limit = today.AddDays(Rules.ExpiryDays);
            var lots = await db.Set<StockBalance>().AsNoTracking()
                .Where(b => b.OnHand > 0 && b.Lot.ExpiryDate != null && b.Lot.ExpiryDate <= limit && warehouses.Any(w => w.Id == b.WarehouseId))
                .GroupBy(b => new { b.WarehouseId, b.LotId, b.Lot.LotNumber, b.Product.Name, b.Lot.ExpiryDate })
                .Select(g => new { g.Key.WarehouseId, g.Key.LotId, g.Key.LotNumber, Product = g.Key.Name, g.Key.ExpiryDate, Qty = g.Sum(b => b.OnHand) })
                .OrderBy(x => x.ExpiryDate).Take(take).ToListAsync(ct);
            items.AddRange(lots.Where(x => Rules.ExpiresSoon(x.ExpiryDate, today)).Select(x => Notice(Rules.LotExpiring, x.WarehouseId + "-" + x.LotId, "Истекает срок годности",
                $"{x.Product}, партия {x.LotNumber}: до {x.ExpiryDate:dd.MM.yyyy}.", now, "#/stock")));
            var low = await db.Set<StockBalance>().AsNoTracking()
                .Where(b => b.Product.MinStock > 0 && warehouses.Any(w => w.Id == b.WarehouseId))
                .GroupBy(b => new { b.WarehouseId, b.ProductId, b.Product.Name, b.Product.MinStock })
                .Select(g => new { g.Key.WarehouseId, g.Key.ProductId, g.Key.Name, g.Key.MinStock, Available = g.Where(b => b.State == "available").Sum(b => b.OnHand - b.Reserved) })
                .Where(x => x.Available < x.MinStock).OrderBy(x => x.Name).Take(take).ToListAsync(ct);
            items.AddRange(low.Where(x => Rules.BelowMinimum(x.Available, x.MinStock)).Select(x => Notice(Rules.LowStock, x.WarehouseId + "-" + x.ProductId, "Низкий остаток товара",
                $"{x.Name}: доступно {x.Available.ToString("0.##", inv)}, минимум {x.MinStock.ToString("0.##", inv)}.", now, "#/stock")));
        }

        // Безопасность: только события текущего сотрудника за 24 часа.
        var since = now.AddHours(-Rules.SecurityWindowHours);
        var failed = await db.AuditEvents.AsNoTracking().Where(a => a.UserId == me && a.Action == "login_failed" && a.CreatedAt > since)
            .OrderByDescending(a => a.Id).Select(a => new { a.Id, a.CreatedAt }).Take(take).ToListAsync(ct);
        if (failed.Count > 0)
            items.Add(Notice(Rules.SecurityFailedLogins, failed[0].Id, "Неудачные попытки входа", $"Неудачных попыток входа в вашу учётную запись за 24 часа: {failed.Count}.", failed[0].CreatedAt, "#/security"));
        var devices = await db.AuditEvents.AsNoTracking().Where(a => a.UserId == me && a.Action == "login_new_device" && a.CreatedAt > since)
            .OrderByDescending(a => a.Id).Select(a => new { a.Id, a.CreatedAt }).Take(5).ToListAsync(ct);
        items.AddRange(devices.Select(a => Notice(Rules.SecurityNewDevice, a.Id, "Вход с нового устройства", "В вашу учётную запись выполнен вход с нового устройства.", a.CreatedAt, "#/security")));

        // Резервная копия: только администратору.
        if (Is(Admin))
        {
            var status = await backups.StatusAsync(ct);
            var issue = Rules.BackupIssue(status.Status, status.LastSuccessfulAt, now);
            if (issue is not null)
                items.Add(Notice(Rules.BackupProblem, issue, "Резервное копирование",
                    issue == "failed" ? "Последняя попытка резервного копирования завершилась ошибкой." : "Последней успешной резервной копии нет или ей больше 24 часов.", status.LastAttemptAt ?? now, "#/backups"));
        }

        // Остальные оповещения фоновых задач (резервные копии, сроки годности и остатки уже учтены выше).
        var covered = new[] { "backup_failed", "backup_overdue", "lots_expiring", "stock_below_minimum" };
        foreach (var alert in (await AutomationAlertsFor(ctx, db, access, automation)).Where(x => !covered.Contains(x.Code)))
            items.Add(new NoticeItem(Rules.Id(Rules.Automation, alert.Code), Rules.Automation, Rules.Warning, "Оповещение системы", alert.Message, now, "#/overview"));

        return Results.Ok(items.OrderBy(x => x.Severity == Rules.Urgent ? 0 : x.Severity == Rules.Warning ? 1 : 2).ThenByDescending(x => x.CreatedAt).ToList());
    }
}
