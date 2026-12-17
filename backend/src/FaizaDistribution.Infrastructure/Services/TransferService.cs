using FaizaDistribution.Application;
using FaizaDistribution.Domain;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Infrastructure;

/// <summary>
/// Межкассовый перевод в одной транзакции Serializable: блокировка обеих касс и смен (по возрастанию Id, без взаимоблокировок),
/// проверка остатка на каждую дату и лимита получателя, два проведённых документа (РКО и ПКО), аудит.
/// V11 (F-002): перевод от порога организации (или по явной просьбе автора) создаётся черновиком pending_approval
/// и не меняет остатков; проведение выполняет независимый согласующий. Порядок блокировок при согласовании:
/// перевод → кассы → смены (как документ → касса → смена в LedgerService).
/// </summary>
public sealed class TransferService(CashDb db, Audit audit, ICashboxAccess access, IApprovalPolicy policy) : ITransferService
{
    const string CategoryName = "Межкассовые переводы";
    const decimal MaxBalance = 9999999999999999.99m;
    static readonly string[] ApproverRoles = ["admin", "accountant", "director", "cfo"];

    // V11 Phase 03: повтор целой Serializable-транзакции при ложном конфликте (см. SerializableRetry).
    public Task<TransferResult> Create(CashTransferInput x, Guid userId, CancellationToken ct = default) =>
        SerializableRetry.Run(db, () => CreateOnce(x, userId, ct), ct);

    private async Task<TransferResult> CreateOnce(CashTransferInput x, Guid userId, CancellationToken ct)
    {
        var description = x.Description?.Trim();
        if (x.SourceCashboxId == x.TargetCashboxId || !Money.IsValid(x.Amount) || x.Date == DateOnly.MinValue || x.Date > BusinessClock.Today
            || x.RequestKey == Guid.Empty || string.IsNullOrWhiteSpace(description) || description.Length > 500 || description.Contains('\0'))
            throw new BusinessException("Некорректные данные перевода.", 400);
        await access.Require(userId, x.SourceCashboxId, ct);
        await access.Require(userId, x.TargetCashboxId, ct);

        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var existing = await db.Transfers.AsNoTracking().SingleOrDefaultAsync(t => t.CreatedBy == userId && t.RequestKey == x.RequestKey, ct);
        if (existing is not null)
        {
            if (existing.SourceCashboxId != x.SourceCashboxId || existing.TargetCashboxId != x.TargetCashboxId || existing.Date != x.Date || existing.Amount != x.Amount || existing.Description != description)
                throw new BusinessException("Ключ уже использован для другого запроса.", 409);
            return new TransferResult(existing, Replayed: true);
        }

        var (source, target) = await LockCashboxes(x.SourceCashboxId, x.TargetCashboxId, ct);
        await EnsureDateAllowed(source, target, x.Date, ct);

        var expenseCategoryId = await DocumentSupport.SystemCategoryId(db, "expense", CategoryName, ct);
        var levels = await policy.RequiredLevelsForPayment(userId, source.BranchId, expenseCategoryId, x.Amount, ct);
        var threshold = await db.Organizations.Select(o => o.TransferApprovalThreshold).SingleAsync(ct);
        var route = TransferApprovalRules.Route(x.Amount, threshold, levels, x.SubmitForApproval);
        // Direct posting cannot bypass the source branch's expense approval policy.
        if (route == TransferRoute.Blocked)
            throw new BusinessException("Перевод требует согласования. Прямое проведение запрещено.", 409);

        var transfer = new CashTransfer
        {
            SourceCashboxId = source.Id, TargetCashboxId = target.Id, Date = x.Date, Amount = x.Amount, Description = description,
            RequestKey = x.RequestKey, CreatedBy = userId, Number = await Numbers.Transfer(db, x.Date, ct)
        };
        if (route == TransferRoute.Approval)
        {
            // Черновик не трогает смены, остатки и нумерацию ПКО/РКО: всё это проверяется заново при проведении.
            transfer.Status = TransferApprovalRules.Pending;
            transfer.RequiredApprovals = TransferApprovalRules.RequiredApprovals(levels);
            db.Transfers.Add(transfer);
            await db.SaveChangesAsync(ct);
            db.TransferDecisions.Add(new CashTransferDecision { TransferId = transfer.Id, Action = "submitted", ActorId = userId, Amount = transfer.Amount });
            await db.SaveChangesAsync(ct);
            await audit.Add(userId, "cash_transfer_submitted", "cash_transfer", transfer.Id,
                new { transfer.Number, transfer.SourceCashboxId, transfer.TargetCashboxId, transfer.Amount, transfer.RequiredApprovals, threshold },
                new AuditScope(CashboxId: transfer.SourceCashboxId, BranchId: source.BranchId));
            await tx.CommitAsync(ct);
            return new TransferResult(transfer, Replayed: false);
        }

        db.Transfers.Add(transfer);
        await db.SaveChangesAsync(ct);
        await PostLocked(transfer, source, target, expenseCategoryId, userId, ct);
        await tx.CommitAsync(ct);
        return new TransferResult(transfer, Replayed: false);
    }

    // V11 Phase 03: повтор целой Serializable-транзакции при ложном конфликте (см. SerializableRetry).
    public Task<TransferResult> Approve(long transferId, string? comment, Guid approverId, CancellationToken ct = default) =>
        SerializableRetry.Run(db, () => ApproveOnce(transferId, comment, approverId, ct), ct);

    private async Task<TransferResult> ApproveOnce(long transferId, string? comment, Guid approverId, CancellationToken ct)
    {
        if (TransferApprovalRules.ValidateReason(comment, required: false) is { } error) throw new BusinessException(error, 400);
        comment = string.IsNullOrWhiteSpace(comment) ? null : comment.Trim();
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var transfer = await LockTransfer(transferId, approverId, ct);
        if (!TransferApprovalRules.CanDecide(transfer.CreatedBy, approverId))
            await DenySelfDecision(transfer, approverId, tx, ct);
        // Повтор того же согласования (сетевой ретрай) возвращает текущее состояние, а не вторую подпись.
        var alreadyApproved = await db.TransferDecisions.AnyAsync(d => d.TransferId == transfer.Id && d.ActorId == approverId && (d.Action == "approved" || d.Action == "approved_level"), ct);
        if (alreadyApproved && transfer.Status is TransferApprovalRules.Posted or TransferApprovalRules.Pending)
            return new TransferResult(transfer, Replayed: true);
        if (!TransferApprovalRules.CanTransition(transfer.Status, TransferApprovalRules.Posted))
            throw new BusinessException("Перевод не ожидает согласования или решение уже принято.", 409);
        if (!await policy.CanApproveAmount(approverId, transfer.Amount, ct))
            throw new BusinessException("Сумма превышает ваш лимит согласования.", 403);

        var (source, target) = await LockCashboxes(transfer.SourceCashboxId, transfer.TargetCashboxId, ct);
        var ready = TransferApprovalRules.ReadyToPost(await ValidApprovals(transfer, ct) + 1, transfer.RequiredApprovals);
        db.TransferDecisions.Add(new CashTransferDecision { TransferId = transfer.Id, Action = ready ? "approved" : "approved_level", ActorId = approverId, Reason = comment, Amount = transfer.Amount });
        if (ready)
        {
            // Проведение заново проверяет смены, закрытые периоды, остаток и лимит; при ошибке откатывается и решение.
            await EnsureDateAllowed(source, target, transfer.Date, ct);
            var expenseCategoryId = await DocumentSupport.SystemCategoryId(db, "expense", CategoryName, ct);
            (transfer.DecidedBy, transfer.DecidedAt) = (approverId, DateTime.UtcNow);
            await PostLocked(transfer, source, target, expenseCategoryId, approverId, ct);
        }
        else await db.SaveChangesAsync(ct);
        await audit.Add(approverId, ready ? "cash_transfer_approved" : "cash_transfer_approved_level", "cash_transfer", transfer.Id,
            new { transfer.Number, transfer.Amount, transfer.RequiredApprovals, comment },
            new AuditScope(CashboxId: transfer.SourceCashboxId, BranchId: source.BranchId, Reason: comment));
        await tx.CommitAsync(ct);
        return new TransferResult(transfer, Replayed: false);
    }

    // V11 Phase 03: повтор целой Serializable-транзакции при ложном конфликте (см. SerializableRetry).
    public Task<TransferResult> Reject(long transferId, string? reason, Guid approverId, CancellationToken ct = default) =>
        SerializableRetry.Run(db, () => RejectOnce(transferId, reason, approverId, ct), ct);

    private async Task<TransferResult> RejectOnce(long transferId, string? reason, Guid approverId, CancellationToken ct)
    {
        if (TransferApprovalRules.ValidateReason(reason, required: true) is { } error) throw new BusinessException(error, 400);
        reason = reason!.Trim();
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var transfer = await LockTransfer(transferId, approverId, ct);
        if (!TransferApprovalRules.CanDecide(transfer.CreatedBy, approverId))
            await DenySelfDecision(transfer, approverId, tx, ct);
        if (transfer.Status == TransferApprovalRules.Rejected && transfer.DecidedBy == approverId && transfer.RejectionReason == reason)
            return new TransferResult(transfer, Replayed: true);
        if (!TransferApprovalRules.CanTransition(transfer.Status, TransferApprovalRules.Rejected))
            throw new BusinessException("Перевод не ожидает согласования или решение уже принято.", 409);
        (transfer.Status, transfer.DecidedBy, transfer.DecidedAt, transfer.RejectionReason) = (TransferApprovalRules.Rejected, approverId, DateTime.UtcNow, reason);
        db.TransferDecisions.Add(new CashTransferDecision { TransferId = transfer.Id, Action = "rejected", ActorId = approverId, Reason = reason, Amount = transfer.Amount });
        await db.SaveChangesAsync(ct);
        await audit.Add(approverId, "cash_transfer_rejected", "cash_transfer", transfer.Id, new { transfer.Number, transfer.Amount },
            new AuditScope(CashboxId: transfer.SourceCashboxId, Reason: reason));
        await tx.CommitAsync(ct);
        return new TransferResult(transfer, Replayed: false);
    }

    async Task<CashTransfer> LockTransfer(long id, Guid actorId, CancellationToken ct)
    {
        var transfer = await db.Transfers.FromSqlInterpolated($"SELECT * FROM \"Transfers\" WHERE \"Id\"={id} FOR UPDATE").SingleOrDefaultAsync(ct)
            ?? throw new BusinessException("Перевод не найден.", 404);
        await access.Require(actorId, transfer.SourceCashboxId, ct);
        await access.Require(actorId, transfer.TargetCashboxId, ct);
        return transfer;
    }

    async Task DenySelfDecision(CashTransfer transfer, Guid actorId, Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction tx, CancellationToken ct)
    {
        await audit.Add(actorId, "cash_transfer_self_denied", "cash_transfer", transfer.Id, new { transfer.Number, transfer.Amount },
            new AuditScope(CashboxId: transfer.SourceCashboxId, Result: "denied"));
        await tx.CommitAsync(ct);
        throw new BusinessException("Нельзя согласовать или отклонить собственный перевод.", 403);
    }

    /// <summary>Действующие согласования: разные сотрудники, не автор, всё ещё активные и с ролью согласующего.</summary>
    async Task<int> ValidApprovals(CashTransfer transfer, CancellationToken ct)
    {
        var actors = await db.TransferDecisions.Where(d => d.TransferId == transfer.Id && (d.Action == "approved" || d.Action == "approved_level") && d.ActorId != transfer.CreatedBy && d.Amount == transfer.Amount)
            .Select(d => d.ActorId).Distinct().ToListAsync(ct);
        if (actors.Count == 0) return 0;
        return await db.Users.CountAsync(u => actors.Contains(u.Id) && u.Active && db.UserRoles.Any(r => r.UserId == u.Id && ApproverRoles.Contains(r.Role.Code)), ct);
    }

    async Task<(Cashbox Source, Cashbox Target)> LockCashboxes(long sourceId, long targetId, CancellationToken ct)
    {
        var ids = new[] { sourceId, targetId }.OrderBy(id => id).ToArray();
        var boxes = await db.Cashboxes.FromSqlInterpolated($"SELECT * FROM \"Cashboxes\" WHERE \"Id\" IN ({ids[0]},{ids[1]}) ORDER BY \"Id\" FOR UPDATE").ToListAsync(ct);
        var source = boxes.SingleOrDefault(b => b.Id == sourceId);
        var target = boxes.SingleOrDefault(b => b.Id == targetId);
        if (source is null || target is null || !source.Active || !target.Active) throw new BusinessException("Касса не найдена.", 404);
        return (source, target);
    }

    async Task EnsureDateAllowed(Cashbox source, Cashbox target, DateOnly date, CancellationToken ct)
    {
        var ids = new[] { source.Id, target.Id };
        var openings = await db.Openings.AsNoTracking().Where(o => ids.Contains(o.CashboxId)).ToDictionaryAsync(o => o.CashboxId, o => o.Date, ct);
        if (openings.TryGetValue(source.Id, out var sourceOpening) && date < sourceOpening || openings.TryGetValue(target.Id, out var targetOpening) && date < targetOpening)
            throw new BusinessException("Дата перевода раньше начального остатка кассы.", 400);
        if (await db.Shifts.AsNoTracking().AnyAsync(s => ids.Contains(s.CashboxId) && s.Status == "closed" && s.Date > date, ct))
            throw new BusinessException("Нельзя провести перевод до уже закрытых смен.", 409);
        var periodClosed = await db.FinancialPeriods.AsNoTracking().AnyAsync(p =>
            p.Status == "closed" &&
            (p.BranchId == null || p.BranchId == source.BranchId || p.BranchId == target.BranchId) &&
            p.StartDate <= date && p.EndDate >= date, ct);
        if (periodClosed)
            throw new BusinessException("Дата перевода входит в закрытый финансовый период.", 409);
    }

    /// <summary>Проводит сохранённый перевод при уже заблокированных кассах: смены, остаток, лимит, РКО и ПКО, аудит.</summary>
    async Task PostLocked(CashTransfer transfer, Cashbox source, Cashbox target, long expenseCategoryId, Guid actorId, CancellationToken ct)
    {
        var ids = new[] { source.Id, target.Id }.OrderBy(id => id).ToArray();
        var shifts = await db.Shifts.FromSqlInterpolated($"SELECT * FROM \"Shifts\" WHERE \"CashboxId\" IN ({ids[0]},{ids[1]}) AND \"Date\"={transfer.Date} ORDER BY \"CashboxId\" FOR UPDATE").ToListAsync(ct);
        var sourceShift = shifts.SingleOrDefault(s => s.CashboxId == source.Id);
        var targetShift = shifts.SingleOrDefault(s => s.CashboxId == target.Id);
        if (sourceShift is null || sourceShift.Status != "open" || targetShift is null || targetShift.Status != "open")
            throw new BusinessException("Откройте смену за дату перевода в обеих кассах.", 409);

        var openings = await db.Openings.AsNoTracking().Where(o => ids.Contains(o.CashboxId)).ToDictionaryAsync(o => o.CashboxId, o => o.Amount, ct);
        var ledger = await db.Operations.Where(o => ids.Contains(o.CashboxId) && o.Status == "posted")
            .Select(o => new { o.CashboxId, Item = new PostingItem(o.Date, o.PostingSeq, o.Type, o.Amount) }).ToListAsync(ct);
        var sourceLedger = ledger.Where(l => l.CashboxId == source.Id).Select(l => l.Item).ToArray();
        var targetLedger = ledger.Where(l => l.CashboxId == target.Id).Select(l => l.Item).ToArray();
        var sourceOpeningAmount = openings.GetValueOrDefault(source.Id);
        var targetOpeningAmount = openings.GetValueOrDefault(target.Id);
        var sourceSeq = (sourceLedger.Max(o => o.PostingSeq) ?? 0) + 1;
        var targetSeq = (targetLedger.Max(o => o.PostingSeq) ?? 0) + 1;
        var sourceBalance = BalanceRules.BalanceAt(sourceOpeningAmount, sourceLedger, transfer.Date);
        var targetBalance = BalanceRules.BalanceAt(targetOpeningAmount, targetLedger, transfer.Date);
        if (sourceBalance < transfer.Amount || !BalanceRules.CanPost(sourceOpeningAmount, sourceLedger, new(transfer.Date, sourceSeq, "expense", transfer.Amount)))
            throw new BusinessException("В кассе-отправителе недостаточно денег.", 409);
        if (target.BalanceLimit.HasValue && targetBalance + transfer.Amount > target.BalanceLimit.Value || targetBalance + transfer.Amount > MaxBalance)
            throw new BusinessException("Перевод превышает лимит кассы-получателя.", 409);

        var incomeCategoryId = await DocumentSupport.SystemCategoryId(db, "income", CategoryName, ct);
        var year = (short)transfer.Date.Year;
        var sourceNumber = await NextNumber(source.Id, "expense", year, ct);
        var targetNumber = await NextNumber(target.Id, "income", year, ct);
        var sourceOp = Posted(source, sourceShift, transfer, "expense", expenseCategoryId, sourceSeq, $"ПЕРЕВОД-РКО-{source.Code}-{year}-{sourceNumber:D6}", actorId);
        var targetOp = Posted(target, targetShift, transfer, "income", incomeCategoryId, targetSeq, $"ПЕРЕВОД-ПКО-{target.Code}-{year}-{targetNumber:D6}", actorId);
        await DocumentSupport.CaptureSnapshot(db, sourceOp, ct);
        await DocumentSupport.CaptureSnapshot(db, targetOp, ct);
        db.Operations.AddRange(sourceOp, targetOp);
        await db.SaveChangesAsync(ct);

        transfer.SourceOperationId = sourceOp.Id;
        transfer.TargetOperationId = targetOp.Id;
        transfer.Status = TransferApprovalRules.Posted;
        await db.SaveChangesAsync(ct);
        await audit.Add(actorId, "cash_transfer_posted", "cash_transfer", transfer.Id,
            new { transfer.Number, transfer.SourceCashboxId, transfer.TargetCashboxId, transfer.Amount },
            new AuditScope(CashboxId: transfer.SourceCashboxId, ShiftId: sourceShift.Id));
    }

    async Task<int> NextNumber(long cashboxId, string type, short year, CancellationToken ct)
    {
        var counter = await db.Sequences.SingleOrDefaultAsync(s => s.CashboxId == cashboxId && s.Type == type && s.Year == year, ct);
        if (counter is null)
        {
            counter = new DocumentSequence { CashboxId = cashboxId, Type = type, Year = year };
            db.Sequences.Add(counter);
        }
        counter.LastNumber++;
        return counter.LastNumber;
    }

    // Автор документов — автор перевода; проводит тот, кто провёл (при согласовании — согласующий).
    static CashOperation Posted(Cashbox box, CashShift shift, CashTransfer transfer, string type, long categoryId, long seq, string number, Guid postedBy) => new()
    {
        CashboxId = box.Id, Date = transfer.Date, Type = type, Status = "posted", Amount = transfer.Amount,
        Description = "Межкассовый перевод: " + transfer.Description, CategoryId = categoryId, DocumentNumber = number,
        PostingSeq = seq, ShiftId = shift.Id, TransferId = transfer.Id, RequestKey = Guid.NewGuid(),
        CreatedBy = transfer.CreatedBy, PostedBy = postedBy, PostedAt = DateTime.UtcNow
    };
}
