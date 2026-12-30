using FaizaDistribution.Application;
using FaizaDistribution.Domain;
using Microsoft.EntityFrameworkCore;
using Npgsql;
namespace FaizaDistribution.Infrastructure;
public sealed class LedgerService(CashDb db, Audit audit, ICashboxAccess access, IApprovalPolicy policy, IBalanceService balances) : ILedgerService
{
    public async Task<object> Post(long id,int expectedVersion,Guid userId,bool privileged,CancellationToken cancellationToken=default)
    {
        try
        {
            // V11 Phase 03: транзакция повторяется целиком при ложном конфликте сериализации (см. SerializableRetry).
            return await SerializableRetry.Run(db,async()=>
            {
                await using var tx=await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, cancellationToken);
                var result=await PostWithinTransaction(id,expectedVersion,userId,privileged,cancellationToken);
                await tx.CommitAsync(cancellationToken);
                return result;
            },cancellationToken);
        }
        // F-027: 40001 и 40P01 на любой глубине цепочки. После исчерпания попыток повтора — 409, клиент может повторить
        // запрос сам (Post идемпотентен по версии).
        catch (Exception ex) when (PostgresConflicts.IsTransient(ex))
        {
            throw new BusinessException("Проведение документа конфликтует с другой транзакцией. Повторите попытку.", 409);
        }
    }

    public async Task<object> PostWithinTransaction(long id,int expectedVersion,Guid userId,bool privileged,CancellationToken cancellationToken=default)
    {
        var operation=await db.Operations.FromSqlInterpolated($"SELECT * FROM \"Operations\" WHERE \"Id\"={id} FOR UPDATE").SingleOrDefaultAsync(cancellationToken) ?? throw new BusinessException("Операция не найдена",404);
        if(operation.Version!=expectedVersion)throw new BusinessException("Черновик изменён после подтверждения. Обновите документ и подтвердите его снова.",409);
        EnsurePostable(operation.Status);
        var box=await db.Cashboxes.FromSqlInterpolated($"SELECT * FROM \"Cashboxes\" WHERE \"Id\"={operation.CashboxId} FOR UPDATE").SingleAsync(cancellationToken);
        await db.Entry(operation).ReloadAsync(cancellationToken);
        await access.Require(userId,operation.CashboxId,cancellationToken);
        if(operation.CashboxId!=box.Id)throw new BusinessException("Касса черновика изменилась. Повторите запрос.");
        EnsurePostable(operation.Status);
        // Повторная проверка порога согласования при проведении: порог могли изменить после создания черновика.
        // V10: уровни согласования пересчитываются по текущим правилам; согласования перепроверяются (активность, роль, доступ к кассе).
        var levels=Math.Max(operation.RequiresApproval?Math.Max(1,operation.RequiredApprovals):0,await policy.RequiredLevels(operation,cancellationToken));
        if(!ApprovalRules.CanPost(operation.Status,levels>0))throw new BusinessException("Документ требует согласования бухгалтера или руководителя.",409);
        if(levels>0&&await policy.ValidApprovals(operation,cancellationToken)<levels)throw new BusinessException("Документу нужно дополнительное согласование: правила или полномочия согласующих изменились. Отправьте его на согласование снова.",409);
        if(operation.CreatedBy!=userId&&!privileged)throw new BusinessException("Можно проводить только собственный черновик",403);
        if(!box.Active)throw new BusinessException("Касса неактивна");
        if(!Money.IsValid(operation.Amount))throw new BusinessException("Недопустимая сумма",400);
        var today=BusinessClock.Today;
        if(operation.Date>today)throw new BusinessException("Будущая дата недопустима",400);
        var laterClosedShift=await db.Shifts.AsNoTracking()
            .Where(s=>s.CashboxId==box.Id&&s.Status=="closed"&&s.Date>operation.Date)
            .Select(s=>s.Date).OrderByDescending(d=>d).FirstOrDefaultAsync(cancellationToken);
        if(laterClosedShift!=default(DateOnly)&&!ShiftRules.CanOpenOnDate(operation.Date,laterClosedShift))
            throw new BusinessException("Нельзя проводить документ до уже закрытых смен.",409);
        var periodClosed=await db.FinancialPeriods.AsNoTracking().AnyAsync(p=>
            p.Status=="closed"&&(p.BranchId==null||p.BranchId==box.BranchId)&&
            p.StartDate<=operation.Date&&p.EndDate>=operation.Date,cancellationToken);
        if(periodClosed)throw new BusinessException("Дата документа входит в закрытый финансовый период.",409);
        var opening=await db.Openings.SingleOrDefaultAsync(x=>x.CashboxId==box.Id,cancellationToken);
        if(opening!=null&&operation.Date<opening.Date)throw new BusinessException("Дата раньше начала учёта",400);
        // F-025: вместо выгрузки всего журнала кассы — одна строка агрегатов (MAX(PostingSeq), сумма до даты,
        // минимумы нарастающего итога до/после даты). Правила и результат те же, что у BalanceRules по полному списку.
        var window=await balances.PostingWindowAsync(box.Id,operation.Date,cancellationToken);
        var seq=window.MaxSeq+1;
        var shift=await db.Shifts.FromSqlInterpolated($"SELECT * FROM \"Shifts\" WHERE \"CashboxId\"={box.Id} AND \"Date\"={operation.Date} FOR UPDATE").SingleOrDefaultAsync(cancellationToken);
        if(shift is null)throw new BusinessException("Сначала откройте кассовую смену.",409);
        if(shift.Status!="open")throw new BusinessException("Смена за дату документа закрыта. Укажите в черновике дату с открытой сменой и повторите проведение.",409);
        var currentBalance=(opening?.Amount??0)+window.DeltaThroughDate;
        var violation=ShiftRules.Check(currentBalance,box.BalanceLimit,operation.Amount,operation.Type);
        if(violation!=PostingViolation.None)throw new BusinessException(violation switch
        {
            PostingViolation.LimitExceeded=>"Превышен лимит остатка кассы. Сдайте излишек в банк или переведите в другую кассу, затем повторите проведение.",
            PostingViolation.NegativeBalance=>"В кассе недостаточно средств. Уменьшите сумму или пополните кассу, затем повторите проведение.",
            _=>"Проверьте тип, дату, сумму и содержание."
        },409);
        if(!BalanceRules.CanPost(opening?.Amount??0,window,new(operation.Date,seq,operation.Type,operation.Amount)))throw new BusinessException("Расход создаёт отрицательный остаток");
        var counter=await db.Sequences.SingleOrDefaultAsync(x=>x.CashboxId==box.Id&&x.Type==operation.Type&&x.Year==operation.Date.Year,cancellationToken);
        if(counter==null){counter=new(){CashboxId=box.Id,Type=operation.Type,Year=(short)operation.Date.Year};db.Sequences.Add(counter);}
        counter.LastNumber++;operation.ShiftId=shift.Id;operation.PostingSeq=seq;operation.DocumentNumber=$"{(operation.Type=="income"?"ПКО":"РКО")}-{box.Code}-{operation.Date.Year}-{counter.LastNumber:D6}";
        operation.Status="posted";operation.PostedBy=userId;operation.PostedAt=DateTime.UtcNow;operation.Version++;
        if(operation.IsReversal)
        {
            var original=await db.Operations.FromSqlInterpolated($"SELECT * FROM \"Operations\" WHERE \"Id\"={operation.ReversalOfId} FOR UPDATE").SingleOrDefaultAsync(cancellationToken);
            if(original is null || !ReversalRules.MatchesOriginal(operation,original,today))throw new BusinessException("Сторно не соответствует исходному документу.");
            if(original.ReversalId.HasValue || await db.Operations.AnyAsync(x=>x.ReversalOfId==original.Id&&x.Id!=operation.Id,cancellationToken))throw new BusinessException("Документ уже сторнирован");
            if(original.TransferId.HasValue)throw new BusinessException("Документ перевода нельзя сторнировать отдельно. Оформите обратный перевод.");
            if(await DocumentSupport.IsLinkedFinanceDocument(db,original.Id,cancellationToken))throw new BusinessException("Документ банковской операции или перемещения денег сторнируется только вместе с ней (обратной операцией).",409);
            original.ReversalId=operation.Id;original.Version++;
            await ReleaseAllocations(original.Id,userId,cancellationToken);
        }
        await db.SaveChangesAsync(cancellationToken);
        await audit.Add(userId,"operation_posted","operation",operation.Id,new {operation.DocumentNumber,operation.ReversalReason,operation.Amount,operation.Type},new AuditScope(CashboxId:operation.CashboxId,ShiftId:shift.Id,BranchId:box.BranchId,Reason:operation.ReversalReason));
        return operation.View();
    }

    private static void EnsurePostable(string status)
    {
        if(status==ApprovalRules.Posted)throw new BusinessException("Операция уже проведена");
        if(status==ApprovalRules.Pending)throw new BusinessException("Документ ожидает согласования.",409);
        if(status==ApprovalRules.Rejected)throw new BusinessException("Документ отклонён. Исправьте его и отправьте на согласование снова.",409);
    }

    // Сторно отменяет платёж, поэтому погашенная им часть долга снова становится неоплаченной.
    private async Task ReleaseAllocations(long operationId,Guid userId,CancellationToken cancellationToken)
    {
        var allocations=await db.PaymentAllocations.Where(x=>x.OperationId==operationId).OrderBy(x=>x.SettlementId).ToListAsync(cancellationToken);
        foreach(var allocation in allocations)
        {
            var settlement=await db.Settlements.FromSqlInterpolated($"SELECT * FROM \"Settlements\" WHERE \"Id\"={allocation.SettlementId} FOR UPDATE").SingleAsync(cancellationToken);
            settlement.PaidAmount-=allocation.Amount;
            settlement.Status=SettlementRules.StatusFor(settlement.TotalAmount,settlement.PaidAmount);
            db.PaymentAllocations.Remove(allocation);
            await db.SaveChangesAsync(cancellationToken);
            await audit.Add(userId,"settlement_payment_released","settlement",settlement.Id,new{operationId,allocation.Amount,settlement.PaidAmount,settlement.Status});
        }
    }
}
