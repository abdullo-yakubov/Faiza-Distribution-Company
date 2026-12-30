namespace FaizaDistribution.Application;

/// <summary>
/// Обмен с внешней системой (Integration API). Права роли, область доступа и «свою» систему проверяет вызывающий endpoint;
/// ошибки проверки данных — BusinessException, отказы с машинным кодом — IntegrationResult.Error.
/// </summary>
public interface IIntegrationService
{
    /// <summary>authorizeBranch вызывается после проверки данных и до записи: права на филиал проверяет вызывающий.</summary>
    Task<IntegrationResult<IntegrationApplied>> CreateSettlement(IntegrationSettlementInput input, Guid actor,
        Func<long?, Task> authorizeBranch, CancellationToken ct = default);
    Task<IntegrationResult<IntegrationApplied>> CreateCounterparty(IntegrationCounterpartyInput input, Guid actor, CancellationToken ct = default);
    Task<IntegrationResult<IntegrationUpdated>> UpdateCounterparty(string externalId, IntegrationCounterpartyUpdateInput input,
        Guid actor, CancellationToken ct = default);
    Task<IntegrationResult<IntegrationAcknowledged>> Acknowledge(Guid eventId, IntegrationAcknowledgementInput input,
        Guid actor, CancellationToken ct = default);
    Task<IntegrationPaymentPage> Payments(Guid actor, long? since, DateOnly? from, int? limit, CancellationToken ct = default);
    Task<IntegrationEventPage> Events(Guid actor, string? system, long? after, int? limit, CancellationToken ct = default);
    Task<IntegrationResult<IntegrationEventView>> Event(Guid actor, string? system, Guid eventId, CancellationToken ct = default);
}
