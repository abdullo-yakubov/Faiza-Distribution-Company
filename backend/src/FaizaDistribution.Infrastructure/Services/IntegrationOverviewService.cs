using FaizaDistribution.Application;
using FaizaDistribution.Domain;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Infrastructure;

/// <summary>
/// Сводка и список документов обмена с 1С. «Ждёт» — любое событие проведения доступных касс без ответа системы,
/// в том числе ещё не опубликованное и созданное до подключения клиента: 1С читает события с курсора 0 и получит их все.
/// Состояние связи не зависит от отбора по дню и кассе.
/// </summary>
public sealed class IntegrationOverviewService(CashDb db, ICashboxAccess access) : IExchangeOverviewService
{
    sealed class Row
    {
        public IntegrationEvent Event { get; init; } = null!;
        public CashOperation Operation { get; init; } = null!;
        public Cashbox Box { get; init; } = null!;
        public IntegrationAcknowledgement? Ack { get; init; }
    }

    sealed record Client(long Id, string Name, string System, bool Active, DateTime? LastUsedAt, DateTime CreatedAt);

    public async Task<ExchangeSummary> Summary(Guid actor, ExchangeFilter filter, CancellationToken ct = default)
    {
        var (system, systems, clients) = await Resolve(filter.System, ct);
        if (system is null) return new(null, systems, IntegrationRules.StateNotConfigured, null, 0, 0, 0, null);
        var boxes = await access.AllowedCashboxes(actor, ct);

        var scoped = Query(system, Narrow(boxes, filter.CashboxId), filter.Day);
        var waiting = await scoped.CountAsync(x => x.Ack == null, ct);
        var accepted = await scoped.CountAsync(x => x.Ack != null && x.Ack.Status == IntegrationRules.Accepted, ct);
        var rejected = await scoped.CountAsync(x => x.Ack != null && x.Ack.Status == IntegrationRules.Rejected, ct);
        var allRejected = await Query(system, boxes, null).CountAsync(x => x.Ack != null && x.Ack.Status == IntegrationRules.Rejected, ct);

        var own = clients.Where(x => x.System == system).ToList();
        var lastExchange = await LastSuccess(own.Select(x => x.Id).ToList(), ct);
        var lastActive = await LastSuccess(own.Where(x => x.Active).Select(x => x.Id).ToList(), ct);
        var failure = await LastAuthFailure(own, ct);
        var alarm = IntegrationRules.AuthFailureActive(failure?.At, lastExchange) ? failure : null;
        var state = IntegrationRules.State(own.Count > 0, lastActive, alarm is not null, allRejected, DateTime.UtcNow);
        return new(system, systems, state, lastExchange, waiting, accepted, rejected, alarm);
    }

    public async Task<ExchangeDocumentPage> Documents(Guid actor, ExchangeFilter filter, string? status, int? page, int? pageSize, CancellationToken ct = default)
    {
        var number = Math.Max(1, page ?? 1);
        var size = Math.Clamp(pageSize ?? 50, 1, 100);
        var query = await Filtered(actor, filter, status, ct);
        if (query is null) return new(number, size, 0, []);
        var total = await query.CountAsync(ct);
        var skip = (int)Math.Min((long)(number - 1) * size, int.MaxValue);
        return new(number, size, total, await Select(query, skip, size, ct));
    }

    public async Task<IReadOnlyList<ExchangeDocument>> Export(Guid actor, ExchangeFilter filter, string? status, int maxRows, CancellationToken ct = default)
    {
        var query = await Filtered(actor, filter, status, ct);
        if (query is null) return [];
        var rows = await Select(query, 0, maxRows + 1, ct);
        if (rows.Count > maxRows) throw new BusinessException($"Экспорт ограничен {maxRows} строками. Уточните период или фильтр.", 413);
        return rows;
    }

    async Task<IQueryable<Row>?> Filtered(Guid actor, ExchangeFilter filter, string? status, CancellationToken ct)
    {
        var wanted = string.IsNullOrWhiteSpace(status) ? null : status.Trim().ToLowerInvariant();
        if (wanted is not (null or IntegrationRules.Waiting or IntegrationRules.Accepted or IntegrationRules.Rejected))
            throw new BusinessException("Статус: waiting, accepted или rejected. Уберите отбор, чтобы увидеть все документы.", 400);
        var (system, _, _) = await Resolve(filter.System, ct);
        if (system is null) return null;
        var query = Query(system, Narrow(await access.AllowedCashboxes(actor, ct), filter.CashboxId), filter.Day);
        return wanted switch
        {
            null => query,
            IntegrationRules.Waiting => query.Where(x => x.Ack == null),
            _ => query.Where(x => x.Ack != null && x.Ack.Status == wanted),
        };
    }

    static long[] Narrow(long[] boxes, long? cashboxId) => cashboxId is { } id ? boxes.Where(x => x == id).ToArray() : boxes;

    IQueryable<Row> Query(string system, long[] boxes, DateOnly? day)
    {
        var rows = from e in db.IntegrationEvents.AsNoTracking()
                   join o in db.Operations.AsNoTracking() on e.OperationId equals o.Id
                   join b in db.Cashboxes.AsNoTracking() on o.CashboxId equals b.Id
                   join a in db.IntegrationAcknowledgements.AsNoTracking().Where(x => x.System == system) on e.EventId equals a.EventId into acks
                   from a in acks.DefaultIfEmpty()
                   where boxes.Contains(e.CashboxId)
                   select new Row { Event = e, Operation = o, Box = b, Ack = a };
        return day is { } date ? rows.Where(x => x.Operation.Date == date) : rows;
    }

    /// <summary>Отклонённые — первыми по всем страницам, затем новые.</summary>
    static async Task<List<ExchangeDocument>> Select(IQueryable<Row> query, int skip, int take, CancellationToken ct) =>
        await query
            .OrderBy(x => x.Ack != null && x.Ack.Status == IntegrationRules.Rejected ? 0 : 1)
            .ThenByDescending(x => x.Event.Id)
            .Skip(skip).Take(take)
            .Select(x => new ExchangeDocument(x.Event.EventId, x.Event.Sequence, x.Event.Type, x.Operation.DocumentNumber, x.Operation.Date,
                x.Operation.Type, x.Operation.Amount, x.Operation.CashboxId,
                x.Operation.CashboxCodeSnapshot ?? x.Box.Code, x.Operation.CashboxNameSnapshot ?? x.Box.Name,
                x.Operation.CounterpartyNameSnapshot ?? x.Operation.Counterparty!.Name,
                x.Ack == null ? IntegrationRules.Waiting : x.Ack.Status,
                x.Ack!.ExternalNumber, x.Ack!.Error, (DateTime?)x.Ack!.AcknowledgedAt))
            .ToListAsync(ct);

    /// <summary>Система по умолчанию — у действующего клиента с самым поздним обращением.</summary>
    async Task<(string? System, string[] Systems, List<Client> Clients)> Resolve(string? requested, CancellationToken ct)
    {
        var clients = await db.IntegrationClients.AsNoTracking()
            .Select(x => new Client(x.Id, x.Name, x.System, x.Active, x.LastUsedAt, x.CreatedAt)).ToListAsync(ct);
        var systems = clients.Select(x => x.System).Distinct().Order(StringComparer.Ordinal).ToArray();
        var system = string.IsNullOrWhiteSpace(requested)
            ? clients.OrderByDescending(x => x.Active).ThenByDescending(x => x.LastUsedAt ?? DateTime.MinValue).ThenByDescending(x => x.CreatedAt)
                .Select(x => x.System).FirstOrDefault()
            : IntegrationRules.Key(requested, "system").System;
        return (system, systems, clients);
    }

    async Task<DateTime?> LastSuccess(List<long> clientIds, CancellationToken ct)
    {
        if (clientIds.Count == 0) return null;
        return await db.AuditEvents.AsNoTracking()
            .Where(x => x.Action == "integration_client_call" && x.Entity == "integration_client" && x.Result == "success"
                && x.EntityId != null && clientIds.Contains(x.EntityId.Value))
            .OrderByDescending(x => x.Id).Select(x => (DateTime?)x.CreatedAt).FirstOrDefaultAsync(ct);
    }

    async Task<ExchangeAuthFailure?> LastAuthFailure(List<Client> clients, CancellationToken ct)
    {
        if (clients.Count == 0) return null;
        var ids = clients.Select(x => x.Id).ToList();
        var reasons = IntegrationRules.AuthFailureReasons;
        var row = await db.AuditEvents.AsNoTracking()
            .Where(x => x.Action == "integration_client_denied" && x.Entity == "integration_client" && x.EntityId != null
                && ids.Contains(x.EntityId.Value) && reasons.Contains(x.Reason!))
            .OrderByDescending(x => x.Id).Select(x => new { x.CreatedAt, x.EntityId }).FirstOrDefaultAsync(ct);
        return row is null ? null : new(row.CreatedAt, clients.First(x => x.Id == row.EntityId).Name);
    }
}
