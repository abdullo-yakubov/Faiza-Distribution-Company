using FaizaDistribution.Application;
using FaizaDistribution.Domain;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Infrastructure;

/// <summary>F-024: ручные задолженности. Перенесено из SettlementEndpoints; тексты, коды и порядок проверок прежние.</summary>
public sealed class DebtDocumentService(CashDb db, Audit audit, ICashboxAccess access) : IDebtDocumentService
{
    public async Task<FinanceResult<Settlement>> Create(SettlementInput x, Guid actor, BranchScopeProvider branchScope, CancellationToken ct = default)
    {
        var direction = x.Direction?.Trim().ToLowerInvariant();
        var basis = x.BasisType?.Trim().ToLowerInvariant();
        var reference = x.BasisReference?.Trim();
        var today = BusinessClock.Today;
        if (direction is not ("receivable" or "payable") || basis is not ("order" or "delivery" or "return" or "manual") || string.IsNullOrEmpty(reference) || reference.Length > 120 || reference.Contains('\0')
            || !Money.IsValid(x.TotalAmount) || x.DueDate < today.AddYears(-20) || x.DueDate > today.AddYears(50) || x.RequestKey == Guid.Empty)
            throw new BusinessException("Проверьте направление, основание, сумму и срок задолженности.", 400);
        var branches = await branchScope(ct);
        var branchId = x.BranchId ?? (branches is { Length: 1 } ? branches[0] : null);
        if (branches is not null && branchId is null) throw new BusinessException("Выберите филиал задолженности.", 400);
        if (branches is not null && !branches.Contains(branchId!.Value)) throw new BusinessException("Нет доступа к филиалу.", 403);
        if (x.RequestKey is { } key && await db.Settlements.AsNoTracking().SingleOrDefaultAsync(s => s.CreatedBy == actor && s.RequestKey == key, ct) is { } saved)
            return saved.CounterpartyId == x.CounterpartyId && saved.Direction == direction && saved.BasisType == basis && saved.BasisReference == reference
                && saved.TotalAmount == x.TotalAmount && saved.DueDate == x.DueDate && saved.BranchId == branchId
                ? new(saved, true)
                : throw new BusinessException("Ключ уже использован для другого запроса.", 409);
        var party = await db.Counterparties.AsNoTracking().SingleOrDefaultAsync(c => c.Id == x.CounterpartyId && c.Active, ct)
            ?? throw new BusinessException("Контрагент не найден.", 400);
        if (branchId.HasValue && !await db.Branches.AnyAsync(b => b.Id == branchId && b.Active, ct)) throw new BusinessException("Филиал не найден.", 400);
        if (x.ResponsibleId.HasValue && !await db.Users.AnyAsync(u => u.Id == x.ResponsibleId && u.Active, ct)) throw new BusinessException("Сотрудник не найден.", 400);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var settlement = new Settlement
        {
            CounterpartyId = party.Id, CounterpartyNameSnapshot = party.Name, Direction = direction, BasisType = basis, BasisReference = reference, TotalAmount = x.TotalAmount,
            DueDate = x.DueDate, BranchId = branchId, ResponsibleId = x.ResponsibleId, RequestKey = x.RequestKey ?? Guid.NewGuid(), CreatedBy = actor
        };
        db.Settlements.Add(settlement);
        await db.SaveChangesAsync(ct);
        await audit.Add(actor, "settlement_created", "settlement", settlement.Id, new { settlement.CounterpartyId, settlement.Direction, settlement.BasisType, settlement.BasisReference, settlement.TotalAmount, settlement.BranchId, settlement.ResponsibleId });
        await tx.CommitAsync(ct);
        return new(settlement, false);
    }

    public async Task<Settlement?> ChangeResponsible(long id, Guid? responsibleId, Guid actor, BranchScopeProvider branchScope, CancellationToken ct = default)
    {
        if (responsibleId.HasValue && !await db.Users.AnyAsync(u => u.Id == responsibleId && u.Active, ct)) throw new BusinessException("Сотрудник не найден.", 400);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var settlement = await Lock(id, branchScope, ct);
        if (settlement is null) return null;
        if (settlement.Status is "paid" or "cancelled") throw new BusinessException("Задолженность уже закрыта.", 409);
        var before = settlement.ResponsibleId;
        settlement.ResponsibleId = responsibleId;
        await db.SaveChangesAsync(ct);
        await audit.Add(actor, "settlement_responsible_changed", "settlement", id, new { before, after = responsibleId });
        await tx.CommitAsync(ct);
        return settlement;
    }

    public async Task<Settlement?> Cancel(long id, string reason, Guid actor, BranchScopeProvider branchScope, CancellationToken ct = default)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var settlement = await Lock(id, branchScope, ct);
        if (settlement is null) return null;
        if (settlement.Status != "open" || settlement.PaidAmount != 0)
            throw new BusinessException("Отменить можно только неоплаченную задолженность. Сначала сторнируйте платежи.", 409);
        (settlement.Status, settlement.CancelReason, settlement.CancelledAt, settlement.CancelledBy) = ("cancelled", reason, DateTime.UtcNow, actor);
        await db.SaveChangesAsync(ct);
        await audit.Add(actor, "settlement_cancelled", "settlement", id, new { reason, settlement.TotalAmount });
        await tx.CommitAsync(ct);
        return settlement;
    }

    public async Task<Settlement?> Allocate(long id, PaymentAllocationInput x, Guid actor, BranchScopeProvider branchScope, CancellationToken ct = default)
    {
        // V10: тот же порядок блокировок, что и при проведении сторно (операция → задолженность), иначе встречные
        // распределение и сторно одного платежа взаимно блокировались. Serializable — как у остальных денежных записей.
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var operation = await db.Operations.FromSqlInterpolated($"SELECT * FROM \"Operations\" WHERE \"Id\"={x.OperationId} FOR UPDATE").SingleOrDefaultAsync(ct);
        var settlement = await Lock(id, branchScope, ct);
        if (settlement is null) return null;
        if (settlement.Status == "cancelled") throw new BusinessException("Задолженность отменена.", 409);
        if (operation is null || operation.Status != "posted" || operation.CounterpartyId != settlement.CounterpartyId)
            throw new BusinessException("Платёж должен быть проведён и принадлежать тому же контрагенту.", 400);
        await access.Require(actor, operation.CashboxId, ct);
        if (operation.IsReversal || operation.ReversalId.HasValue) throw new BusinessException("Сторнированный документ нельзя использовать для погашения долга.", 409);
        var expectedType = settlement.Direction == "receivable" ? "income" : "expense";
        if (operation.Type != expectedType) throw new BusinessException("Направление платежа не соответствует задолженности.", 400);
        if (await db.PaymentAllocations.AnyAsync(a => a.SettlementId == id && a.OperationId == x.OperationId, ct)) throw new BusinessException("Этот платёж уже учтён в задолженности.", 409);
        var alreadyAllocated = await db.PaymentAllocations.Where(a => a.OperationId == x.OperationId).SumAsync(a => (decimal?)a.Amount, ct) ?? 0m;
        if (settlement.PaidAmount + x.Amount > settlement.TotalAmount || alreadyAllocated + x.Amount > operation.Amount)
            throw new BusinessException("Сумма платежа превышает остаток задолженности или нераспределённую сумму операции.", 409);
        var allocation = new PaymentAllocation { SettlementId = id, OperationId = x.OperationId, Amount = x.Amount, CreatedBy = actor };
        settlement.PaidAmount += x.Amount;
        settlement.Status = SettlementRules.StatusFor(settlement.TotalAmount, settlement.PaidAmount);
        db.PaymentAllocations.Add(allocation);
        await db.SaveChangesAsync(ct);
        await audit.Add(actor, "settlement_payment_allocated", "settlement", id, new { allocation.OperationId, allocation.Amount, settlement.PaidAmount, settlement.Status });
        await tx.CommitAsync(ct);
        return settlement;
    }

    /// <summary>Блокирует задолженность (FOR UPDATE); вне видимых филиалов — как отсутствующая.</summary>
    private async Task<Settlement?> Lock(long id, BranchScopeProvider branchScope, CancellationToken ct)
    {
        var branches = await branchScope(ct);
        var row = await db.Settlements.FromSqlInterpolated($"SELECT * FROM \"Settlements\" WHERE \"Id\"={id} FOR UPDATE").SingleOrDefaultAsync(ct);
        return row is null || branches is not null && row.BranchId is { } branch && !branches.Contains(branch) ? null : row;
    }
}
