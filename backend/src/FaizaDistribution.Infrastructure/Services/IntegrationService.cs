using System.Data;
using FaizaDistribution.Application;
using FaizaDistribution.Domain;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Infrastructure;

/// <summary>
/// Приём данных внешней системы и выдача событий проведения. Идемпотентность — по (system, entityType, externalId):
/// повтор с теми же данными возвращает тот же объект, с другими — 409 integration_conflict; попытки пишутся в журнал.
/// </summary>
public sealed class IntegrationService(CashDb db, Audit audit, ISettlementService settlements, ICashboxAccess access) : IIntegrationService
{
    const int MaxAttempts = 3;

    public async Task<IntegrationResult<IntegrationApplied>> CreateCounterparty(IntegrationCounterpartyInput x, Guid actor, CancellationToken ct = default)
    {
        var (system, externalId) = IntegrationRules.Key(x.System, x.ExternalId);
        var (name, kind, tax, invalid) = Party(x.Name, x.Kind, x.TaxCode);
        if (invalid is not null) return IntegrationResult<IntegrationApplied>.Fail(invalid);
        var hash = IntegrationRules.PayloadHash(new { name, kind, tax });
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        if (await Replay(actor, system, "counterparty", externalId, hash, ct) is { } replay) { await tx.CommitAsync(ct); return replay; }
        var party = new Counterparty { Name = name, Kind = kind, TaxCode = tax };
        db.Counterparties.Add(party);
        await db.SaveChangesAsync(ct);
        var row = new IntegrationExchange { System = system, EntityType = "counterparty", ExternalId = externalId, EntityId = party.Id, PayloadHash = hash, CreatedBy = actor };
        db.IntegrationExchanges.Add(row);
        await db.SaveChangesAsync(ct);
        await audit.Add(actor, "integration_applied", "integration_exchange", row.Id, new { system, type = "counterparty", externalId, party.Id });
        await tx.CommitAsync(ct);
        return IntegrationResult<IntegrationApplied>.Ok(new(row.Id, "counterparty", party.Id, externalId, false));
    }

    public async Task<IntegrationResult<IntegrationApplied>> CreateSettlement(IntegrationSettlementInput x, Guid actor,
        Func<long?, Task> authorizeBranch, CancellationToken ct = default)
    {
        var (system, externalId) = IntegrationRules.Key(x.System, x.ExternalId);
        var direction = x.Direction?.Trim().ToLowerInvariant();
        if (direction is not ("receivable" or "payable") || !Money.IsValid(x.TotalAmount))
            return IntegrationResult<IntegrationApplied>.Fail(new(400, "", "Проверьте направление и сумму задолженности."));
        var reference = FinanceLedger.Text(x.BasisReference, 120, "Укажите номер документа-основания (до 120 символов).");
        var (_, partyExternal) = IntegrationRules.Key(system, x.CounterpartyExternalId);
        await authorizeBranch(x.BranchId);
        var hash = IntegrationRules.PayloadHash(new { direction, partyExternal, reference, x.TotalAmount, x.DueDate, x.BranchId });
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        if (await Replay(actor, system, "settlement", externalId, hash, ct) is { } replay) { await tx.CommitAsync(ct); return replay; }
        var partyId = await db.IntegrationExchanges.Where(e => e.System == system && e.EntityType == "counterparty" && e.ExternalId == partyExternal)
            .Select(e => e.EntityId).SingleOrDefaultAsync(ct);
        if (partyId is null)
            return IntegrationResult<IntegrationApplied>.Fail(new(422, "integration_missing_counterparty", "Контрагент с таким внешним идентификатором ещё не передан."));
        var row = new IntegrationExchange { System = system, EntityType = "settlement", ExternalId = externalId, PayloadHash = hash, CreatedBy = actor };
        db.IntegrationExchanges.Add(row);
        await db.SaveChangesAsync(ct);
        var source = new SettlementSource("integration-" + system, "external", row.Id, reference, partyId.Value, x.BranchId, x.TotalAmount, x.DueDate, actor);
        row.EntityId = direction == "receivable" ? await settlements.CreateReceivable(source, ct) : await settlements.CreatePayable(source, ct);
        await db.SaveChangesAsync(ct);
        await audit.Add(actor, "integration_applied", "integration_exchange", row.Id, new { system, type = "settlement", externalId, row.EntityId });
        await tx.CommitAsync(ct);
        return IntegrationResult<IntegrationApplied>.Ok(new(row.Id, "settlement", row.EntityId, externalId, false));
    }

    public async Task<IntegrationResult<IntegrationUpdated>> UpdateCounterparty(string externalId, IntegrationCounterpartyUpdateInput x,
        Guid actor, CancellationToken ct = default)
    {
        var (system, key) = IntegrationRules.Key(x.System, externalId);
        var (name, kind, tax, invalid) = Party(x.Name, x.Kind, x.TaxCode);
        if (invalid is not null) return IntegrationResult<IntegrationUpdated>.Fail(invalid);
        var hash = IntegrationRules.PayloadHash(new { name, kind, tax });
        return await Serializable(async () =>
        {
            var unknown = new IntegrationError(404, "integration_unknown_counterparty",
                "Контрагент с таким внешним идентификатором не передавался. Сначала создайте его запросом POST /counterparties.");
            var row = await db.IntegrationExchanges.SingleOrDefaultAsync(e => e.System == system && e.EntityType == "counterparty" && e.ExternalId == key, ct);
            if (row?.EntityId is not { } partyId) return IntegrationResult<IntegrationUpdated>.Fail(unknown);
            var party = await db.Counterparties.SingleOrDefaultAsync(p => p.Id == partyId, ct);
            if (party is null) return IntegrationResult<IntegrationUpdated>.Fail(unknown);
            // Сравнение с фактическими значениями, а не с прошлым запросом: сотрудник мог изменить карточку после 1С.
            var updated = party.Name != name || party.Kind != kind || party.TaxCode != tax;
            var old = new { party.Name, party.Kind, party.TaxCode };
            party.Name = name;
            party.Kind = kind;
            party.TaxCode = tax;
            row.PayloadHash = hash;
            row.Error = null;
            row.Attempts++;
            row.UpdatedAt = DateTime.UtcNow;
            await db.SaveChangesAsync(ct);
            await audit.Add(actor, updated ? "integration_updated" : "integration_replayed", "integration_exchange", row.Id,
                new { system, type = "counterparty", externalId = key, entityId = partyId, old, @new = new { Name = name, Kind = kind, TaxCode = tax } });
            return IntegrationResult<IntegrationUpdated>.Ok(new(row.Id, "counterparty", partyId, key, updated));
        }, ct);
    }

    public async Task<IntegrationResult<IntegrationAcknowledged>> Acknowledge(Guid eventId, IntegrationAcknowledgementInput x,
        Guid actor, CancellationToken ct = default)
    {
        var (system, _) = IntegrationRules.Key(x.System, "event");
        var next = IntegrationRules.Acknowledgement(x.Status, x.ExternalNumber, x.Error);
        var boxes = await access.AllowedCashboxes(actor, ct);
        return await Serializable(async () =>
        {
            var target = await db.IntegrationEvents.AsNoTracking()
                .Where(e => e.EventId == eventId && e.Sequence != null && boxes.Contains(e.CashboxId))
                .Select(e => new { e.CashboxId }).SingleOrDefaultAsync(ct);
            if (target is null) return IntegrationResult<IntegrationAcknowledged>.Fail(UnknownEvent);
            var row = await db.IntegrationAcknowledgements.SingleOrDefaultAsync(a => a.System == system && a.EventId == eventId, ct);
            var current = row is null ? null : new IntegrationAckData(row.Status, row.ExternalNumber, row.Error);
            var decision = IntegrationRules.Decide(current, next);
            var scope = new AuditScope(CashboxId: target.CashboxId);
            if (decision == IntegrationAckDecision.Replay)
                return IntegrationResult<IntegrationAcknowledged>.Ok(View(row!, true));
            if (decision == IntegrationAckDecision.Conflict)
            {
                await audit.Add(actor, "integration_conflict", "integration_acknowledgement", row!.Id,
                    new { system, eventId, status = next.Status, next.ExternalNumber, next.Error }, scope with { Result = "failed" });
                return IntegrationResult<IntegrationAcknowledged>.Fail(new(409, "acknowledgement_conflict",
                    "Событие уже принято с другими данными. Принятый ответ изменить нельзя — проверьте номер документа в 1С."));
            }
            if (row is null)
            {
                row = new IntegrationAcknowledgement { System = system, EventId = eventId };
                db.IntegrationAcknowledgements.Add(row);
            }
            row.Status = next.Status;
            row.ExternalNumber = next.ExternalNumber;
            row.Error = next.Error;
            row.CreatedBy = actor;
            row.AcknowledgedAt = DateTime.UtcNow;
            await db.SaveChangesAsync(ct);
            await audit.Add(actor, "integration_acknowledged", "integration_acknowledgement", row.Id,
                new { system, eventId, status = next.Status, next.ExternalNumber, next.Error, previous = current }, scope);
            return IntegrationResult<IntegrationAcknowledged>.Ok(View(row, false));
        }, ct);

        static IntegrationAcknowledged View(IntegrationAcknowledgement row, bool replayed) =>
            new(row.EventId, row.System, row.Status, row.ExternalNumber, row.Error, row.AcknowledgedAt, replayed);
    }

    public async Task<IntegrationPaymentPage> Payments(Guid actor, long? since, DateOnly? from, int? limit, CancellationToken ct = default)
    {
        var boxes = await access.AllowedCashboxes(actor, ct);
        var take = Math.Clamp(limit ?? 200, 1, 1000);
        var rows = await db.Operations.AsNoTracking()
            .Where(o => o.Status == "posted" && o.Id > (since ?? 0) && (from == null || o.Date >= from) && boxes.Contains(o.CashboxId))
            .OrderBy(o => o.Id).Take(take)
            .Select(o => new IntegrationPaymentRow(o.Id, o.DocumentNumber, o.Date, o.Type, o.Amount, o.CashboxId, o.CounterpartyId,
                o.CategoryId, o.IsReversal, o.ReversalOfId, o.TransferId, o.PostedAt))
            .ToListAsync(ct);
        return new(rows, rows.Count == take ? rows[^1].Id : null);
    }

    public async Task<IntegrationEventPage> Events(Guid actor, string? system, long? after, int? limit, CancellationToken ct = default)
    {
        var cursor = after ?? 0;
        await IntegrationOutbox.PublishPending(db, ct);
        var boxes = await access.AllowedCashboxes(actor, ct);
        var take = Math.Clamp(limit ?? 200, 1, 1000);
        // Окно курсора считается по всем событиям, чтобы чужие кассы не останавливали чтение.
        var window = await db.IntegrationEvents.AsNoTracking().Where(e => e.Sequence > cursor).OrderBy(e => e.Sequence).Take(take)
            .Select(e => new { e.Sequence }).ToListAsync(ct);
        var last = window.Count > 0 ? window[^1].Sequence!.Value : cursor;
        var items = await Enrich(db.IntegrationEvents.Where(e => e.Sequence > cursor && e.Sequence <= last && boxes.Contains(e.CashboxId)),
            system, boxes, ct);
        return new(items, last, window.Count == take);
    }

    public async Task<IntegrationResult<IntegrationEventView>> Event(Guid actor, string? system, Guid eventId, CancellationToken ct = default)
    {
        var boxes = await access.AllowedCashboxes(actor, ct);
        var items = await Enrich(db.IntegrationEvents.Where(e => e.EventId == eventId && e.Sequence != null && boxes.Contains(e.CashboxId)),
            system, boxes, ct);
        return items.Count == 0
            ? IntegrationResult<IntegrationEventView>.Fail(UnknownEvent)
            : IntegrationResult<IntegrationEventView>.Ok(items[0]);
    }

    static IntegrationError UnknownEvent => new(404, "integration_unknown_event", "Событие не найдено. Проверьте eventId из ответа GET /events.");

    /// <summary>Пакетная загрузка справочников для страницы событий: число запросов не зависит от её размера.</summary>
    async Task<List<IntegrationEventView>> Enrich(IQueryable<IntegrationEvent> events, string? system, long[] allowed, CancellationToken ct)
    {
        var rows = await (from e in events.AsNoTracking()
                          join o in db.Operations.AsNoTracking() on e.OperationId equals o.Id
                          orderby e.Sequence
                          select new { Event = e, Operation = o }).ToListAsync(ct);
        if (rows.Count == 0) return [];

        var transferIds = rows.Where(r => r.Operation.TransferId != null).Select(r => r.Operation.TransferId!.Value).Distinct().ToList();
        var transfers = await db.Transfers.AsNoTracking().Where(t => transferIds.Contains(t.Id))
            .Select(t => new { t.Id, t.SourceCashboxId, t.TargetCashboxId }).ToDictionaryAsync(t => t.Id, ct);
        var boxIds = rows.Select(r => r.Operation.CashboxId)
            .Concat(transfers.Values.SelectMany(t => new[] { t.SourceCashboxId, t.TargetCashboxId })).Distinct().ToList();
        var boxes = await db.Cashboxes.AsNoTracking().Where(b => boxIds.Contains(b.Id))
            .Select(b => new { b.Id, b.Code, b.Name }).ToDictionaryAsync(b => b.Id, ct);
        var categoryIds = rows.Select(r => r.Operation.CategoryId).Distinct().ToList();
        var categories = await db.Categories.AsNoTracking().Where(c => categoryIds.Contains(c.Id))
            .Select(c => new { c.Id, c.Name }).ToDictionaryAsync(c => c.Id, c => c.Name, ct);
        var partyIds = rows.Where(r => r.Operation.CounterpartyId != null).Select(r => r.Operation.CounterpartyId!.Value).Distinct().ToList();
        var parties = await db.Counterparties.AsNoTracking().Where(p => partyIds.Contains(p.Id))
            .Select(p => new { p.Id, p.Name, p.TaxCode }).ToDictionaryAsync(p => p.Id, ct);
        var externalIds = new Dictionary<long, string>();
        system = system?.Trim().ToLowerInvariant();
        if (system is not null)
        {
            var nullableIds = partyIds.Select(id => (long?)id).ToList();
            var links = await db.IntegrationExchanges.AsNoTracking()
                .Where(x => x.System == system && x.EntityType == "counterparty" && nullableIds.Contains(x.EntityId))
                .OrderBy(x => x.Id).Select(x => new { x.EntityId, x.ExternalId }).ToListAsync(ct);
            foreach (var link in links) externalIds[link.EntityId!.Value] = link.ExternalId;
        }
        var originalIds = rows.Where(r => r.Operation.ReversalOfId != null).Select(r => r.Operation.ReversalOfId!.Value).Distinct().ToList();
        var originals = await db.Operations.AsNoTracking().Where(o => originalIds.Contains(o.Id))
            .Select(o => new { o.Id, o.DocumentNumber }).ToDictionaryAsync(o => o.Id, o => o.DocumentNumber, ct);

        IntegrationBox? Side(long id) => allowed.Contains(id) && boxes.TryGetValue(id, out var b) ? new(b.Code, b.Name) : null;

        return rows.Select(r =>
        {
            var (e, o) = (r.Event, r.Operation);
            var box = boxes[o.CashboxId];
            var party = o.CounterpartyId is { } partyId && parties.TryGetValue(partyId, out var p)
                ? new IntegrationParty(externalIds.GetValueOrDefault(partyId), o.CounterpartyNameSnapshot ?? p.Name, p.TaxCode)
                : null;
            var transfer = o.TransferId is { } transferId && transfers.TryGetValue(transferId, out var t)
                ? new IntegrationTransfer(t.Id, Side(t.SourceCashboxId), Side(t.TargetCashboxId))
                : null;
            return new IntegrationEventView(e.EventId, e.Sequence, e.Version, e.Type, e.CreatedAt, e.PublishedAt,
                new IntegrationPayment(o.Id, o.DocumentNumber, o.Date, o.Type, o.Amount, o.CashboxId, o.CounterpartyId, o.CategoryId,
                    o.IsReversal, o.ReversalOfId, o.TransferId, o.PostedAt, o.Description,
                    new(o.CashboxCodeSnapshot ?? box.Code, o.CashboxNameSnapshot ?? box.Name), party,
                    new(o.CategoryNameSnapshot ?? categories[o.CategoryId]),
                    o.ReversalOfId is { } originalId ? originals.GetValueOrDefault(originalId) : null, transfer));
        }).ToList();
    }

    static (string Name, string Kind, string? Tax, IntegrationError? Error) Party(string? rawName, string? rawKind, string? rawTax)
    {
        var name = FinanceLedger.Text(rawName, 200, "Укажите наименование контрагента (до 200 символов).");
        var kind = rawKind?.Trim().ToLowerInvariant() ?? "other";
        if (kind is not ("client" or "supplier" or "employee" or "other"))
            return (name, kind, null, new(400, "", "Тип контрагента: client, supplier, employee или other."));
        var tax = string.IsNullOrWhiteSpace(rawTax) ? null : FinanceLedger.Text(rawTax, 20, "ИНН — до 20 символов.");
        return (name, kind, tax, null);
    }

    async Task<IntegrationResult<IntegrationApplied>?> Replay(Guid actor, string system, string type, string externalId, string hash, CancellationToken ct)
    {
        var row = await db.IntegrationExchanges.SingleOrDefaultAsync(x => x.System == system && x.EntityType == type && x.ExternalId == externalId, ct);
        if (row is null) return null;
        row.Attempts++;
        row.UpdatedAt = DateTime.UtcNow;
        var conflict = row.PayloadHash != hash;
        row.Error = conflict ? "Повтор с другими данными отклонён." : row.Error;
        await db.SaveChangesAsync(ct);
        await audit.Add(actor, conflict ? "integration_conflict" : "integration_replayed", "integration_exchange", row.Id, new { system, type, externalId });
        return conflict
            ? IntegrationResult<IntegrationApplied>.Fail(new(409, "integration_conflict", "Внешний идентификатор уже связан с объектом с другими данными.", true, row.EntityId))
            : IntegrationResult<IntegrationApplied>.Ok(new(row.Id, type, row.EntityId, externalId, true));
    }

    /// <summary>
    /// Serializable-транзакция с повтором: при гонке двух одинаковых запросов проигравший получает 40001 или 23505,
    /// а повторная попытка видит уже записанную строку и отвечает как на повтор.
    /// </summary>
    async Task<T> Serializable<T>(Func<Task<T>> work, CancellationToken ct)
    {
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
                var result = await work();
                await tx.CommitAsync(ct);
                return result;
            }
            catch (Exception ex) when (attempt < MaxAttempts && (PostgresConflicts.IsTransient(ex) || PostgresConflicts.IsUniqueViolation(ex)) && !ct.IsCancellationRequested)
            {
                db.ChangeTracker.Clear();
                await Task.Delay(Random.Shared.Next(5, 20) * attempt, ct);
            }
        }
    }
}
