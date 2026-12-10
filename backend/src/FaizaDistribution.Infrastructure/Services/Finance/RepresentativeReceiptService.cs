using FaizaDistribution.Application;
using FaizaDistribution.Domain;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Infrastructure;

/// <summary>
/// F-024: расписки торговых представителей. Перенесено из ReceiptEndpoints; тексты, коды, транзакции и порядок
/// блокировок прежние. При приёме создаётся и проводится приходный документ, поэтому остаток кассы учитывает принятые деньги.
/// </summary>
public sealed class RepresentativeReceiptService(CashDb db, Audit audit, ICashboxAccess access, ILedgerService ledger) : IRepresentativeReceiptService
{
    public const string ReceiptCategory = "Поступления от торговых представителей";

    public async Task<FinanceResult<RepresentativeReceipt>> Create(RepresentativeReceiptInput x, Guid actor, CancellationToken ct = default)
    {
        var reference = x.BasisReference?.Trim();
        if (!Money.IsValid(x.Amount) || x.RequestKey == Guid.Empty || string.IsNullOrEmpty(reference) || reference.Length > 120 || reference.Contains('\0')
            || x.BasisType is not ("order" or "delivery" or "return" or "manual"))
            throw new BusinessException("Проверьте сумму, основание и номер документа.", 400);
        await access.Require(actor, x.CashboxId, ct);
        var existing = await db.RepresentativeReceipts.AsNoTracking().SingleOrDefaultAsync(r => r.CreatedBy == actor && r.RequestKey == x.RequestKey, ct);
        if (existing is not null)
            return existing.RepresentativeId == x.RepresentativeId && existing.CounterpartyId == x.CounterpartyId
                && existing.CashboxId == x.CashboxId && existing.Amount == x.Amount && existing.BasisType == x.BasisType && existing.BasisReference == reference
                ? new(existing, true)
                : throw new BusinessException("Ключ уже использован для другого запроса.", 409);
        if (!await db.Users.AnyAsync(u => u.Id == x.RepresentativeId && u.Active, ct))
            throw new BusinessException("Сотрудник не найден.", 400);
        if (!await db.Counterparties.AnyAsync(c => c.Id == x.CounterpartyId && c.Active && c.Kind == "client", ct))
            throw new BusinessException("Выберите активную торговую точку с типом «Клиент».", 400);
        if (!await db.Cashboxes.AnyAsync(c => c.Id == x.CashboxId && c.Active, ct))
            throw new BusinessException("Касса неактивна", 409);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var receipt = new RepresentativeReceipt
        {
            RepresentativeId = x.RepresentativeId, CounterpartyId = x.CounterpartyId, BasisType = x.BasisType,
            BasisReference = reference, Amount = x.Amount, CashboxId = x.CashboxId, RequestKey = x.RequestKey, CreatedBy = actor
        };
        db.RepresentativeReceipts.Add(receipt);
        await db.SaveChangesAsync(ct);
        await audit.Add(actor, "representative_receipt_created", "representative_receipt", receipt.Id, new { x.RepresentativeId, x.CounterpartyId, x.Amount });
        await tx.CommitAsync(ct);
        return new(receipt, false);
    }

    public async Task<RepresentativeReceipt?> HandOver(long id, Guid actor, CancellationToken ct = default)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var receipt = await Lock(id, ct);
        if (receipt is null) return null;
        await access.Require(actor, receipt.CashboxId, ct);
        if (receipt.Status != "collected") throw new BusinessException("Деньги по этой расписке уже переданы.", 409);
        receipt.Status = "handed_over";
        receipt.HandedOverAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        await audit.Add(actor, "representative_receipt_handed_over", "representative_receipt", id, new { });
        await tx.CommitAsync(ct);
        return receipt;
    }

    public async Task<RepresentativeReceipt?> Accept(long id, Guid actor, CancellationToken ct = default)
    {
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var receipt = await Lock(id, ct);
        if (receipt is null) return null;
        await access.Require(actor, receipt.CashboxId, ct);
        if (receipt.Status != "handed_over") throw new BusinessException("Принять можно только переданные кассиру деньги.", 409);
        if (receipt.RepresentativeId == actor) throw new BusinessException("Нельзя принять в кассу деньги, собранные вами.", 403);

        var operation = new CashOperation
        {
            CashboxId = receipt.CashboxId, Date = BusinessClock.Today, Type = "income", Amount = receipt.Amount,
            Description = $"Деньги торгового представителя, расписка №{receipt.Id}, основание {receipt.BasisReference}",
            CategoryId = await DocumentSupport.SystemCategoryId(db, "income", ReceiptCategory, ct), CounterpartyId = receipt.CounterpartyId, CreatedBy = actor
        };
        await DocumentSupport.CaptureSnapshot(db, operation, ct);
        db.Operations.Add(operation);
        await db.SaveChangesAsync(ct);
        await ledger.PostWithinTransaction(operation.Id, operation.Version, actor, false, ct);

        receipt.Status = "accepted";
        receipt.AcceptedAt = DateTime.UtcNow;
        receipt.AcceptedBy = actor;
        receipt.OperationId = operation.Id;
        await db.SaveChangesAsync(ct);
        await audit.Add(actor, "representative_receipt_accepted", "representative_receipt", id, new { operation.DocumentNumber, receipt.Amount });
        await tx.CommitAsync(ct);
        return receipt;
    }

    public async Task<RepresentativeReceipt?> Cancel(long id, string reason, Guid actor, CancellationToken ct = default)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var receipt = await Lock(id, ct);
        if (receipt is null) return null;
        await access.Require(actor, receipt.CashboxId, ct);
        if (receipt.Status is not ("collected" or "handed_over"))
            throw new BusinessException("Принятую или отменённую расписку отменить нельзя. Принятые деньги исправляются сторно документа.", 409);
        if (receipt.RepresentativeId == actor) throw new BusinessException("Нельзя отменить расписку на деньги, полученные вами.", 403);
        var before = receipt.Status;
        (receipt.Status, receipt.CancelReason, receipt.CancelledAt, receipt.CancelledBy) = ("cancelled", reason, DateTime.UtcNow, actor);
        await db.SaveChangesAsync(ct);
        await audit.Add(actor, "representative_receipt_cancelled", "representative_receipt", id, new { before, reason, receipt.Amount });
        await tx.CommitAsync(ct);
        return receipt;
    }

    private Task<RepresentativeReceipt?> Lock(long id, CancellationToken ct) =>
        db.RepresentativeReceipts.FromSqlInterpolated($"SELECT * FROM \"RepresentativeReceipts\" WHERE \"Id\"={id} FOR UPDATE").SingleOrDefaultAsync(ct);
}
