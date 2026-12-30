namespace FaizaDistribution.Application;

/// <summary>Отказ Integration API с машинным кодом. EntityId выводится только там, где он был в контракте v1.1.</summary>
public sealed record IntegrationError(int Status, string Code, string Message, bool HasEntity = false, long? EntityId = null);

public sealed record IntegrationResult<T>(T? Value, IntegrationError? Error) where T : class
{
    public static IntegrationResult<T> Ok(T value) => new(value, null);
    public static IntegrationResult<T> Fail(IntegrationError error) => new(null, error);
}

public sealed record IntegrationApplied(long ExchangeId, string EntityType, long? EntityId, string ExternalId, bool Replayed);

public sealed record IntegrationUpdated(long ExchangeId, string EntityType, long EntityId, string ExternalId, bool Updated);

public sealed record IntegrationAcknowledged(Guid EventId, string System, string Status, string? ExternalNumber, string? Error,
    DateTime AcknowledgedAt, bool Replayed);

public sealed record IntegrationPaymentRow(long Id, string? DocumentNumber, DateOnly Date, string Type, decimal Amount, long CashboxId,
    long? CounterpartyId, long CategoryId, bool IsReversal, long? ReversalOfId, long? TransferId, DateTime? PostedAt);

public sealed record IntegrationPaymentPage(IReadOnlyList<IntegrationPaymentRow> Items, long? Next);

public sealed record IntegrationBox(string Code, string Name);

public sealed record IntegrationName(string Name);

public sealed record IntegrationParty(string? ExternalId, string Name, string? TaxCode);

/// <summary>Сторона перевода равна null, если эта касса недоступна вызывающему.</summary>
public sealed record IntegrationTransfer(long Id, IntegrationBox? From, IntegrationBox? To);

public sealed record IntegrationPayment(long Id, string? DocumentNumber, DateOnly Date, string Type, decimal Amount, long CashboxId,
    long? CounterpartyId, long CategoryId, bool IsReversal, long? ReversalOfId, long? TransferId, DateTime? PostedAt,
    string Description, IntegrationBox Cashbox, IntegrationParty? Counterparty, IntegrationName Category, string? ReversalOfNumber,
    IntegrationTransfer? Transfer);

public sealed record IntegrationEventView(Guid EventId, long? Sequence, int Version, string Type, DateTime CreatedAt, DateTime? PublishedAt,
    IntegrationPayment Payment);

public sealed record IntegrationEventPage(IReadOnlyList<IntegrationEventView> Items, long Cursor, bool HasMore);

public sealed record ExchangeFilter(string? System, DateOnly? Day, long? CashboxId);

public sealed record ExchangeAuthFailure(DateTime At, string ClientName);

public sealed record ExchangeSummary(string? System, IReadOnlyList<string> Systems, string State, DateTime? LastExchangeAt,
    int Waiting, int Accepted, int Rejected, ExchangeAuthFailure? AuthFailure);

public sealed record ExchangeDocument(Guid EventId, long? Sequence, string EventType, string? DocumentNumber, DateOnly Date, string Type,
    decimal Amount, long CashboxId, string CashboxCode, string CashboxName, string? CounterpartyName, string Status,
    string? ExternalNumber, string? Error, DateTime? AcknowledgedAt);

public sealed record ExchangeDocumentPage(int Page, int PageSize, int Total, IReadOnlyList<ExchangeDocument> Items);
