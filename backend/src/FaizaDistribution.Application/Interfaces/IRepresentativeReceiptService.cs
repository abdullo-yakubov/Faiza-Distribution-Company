using FaizaDistribution.Domain;

namespace FaizaDistribution.Application;

/// <summary>
/// F-024: путь денег торгового представителя collected → handed_over → accepted (или cancelled).
/// Логика перенесена из ReceiptEndpoints без изменения поведения; null — расписка не найдена (404).
/// </summary>
public interface IRepresentativeReceiptService
{
    Task<FinanceResult<RepresentativeReceipt>> Create(RepresentativeReceiptInput input, Guid actor, CancellationToken ct = default);
    Task<RepresentativeReceipt?> HandOver(long id, Guid actor, CancellationToken ct = default);
    /// <summary>Приём в кассу: создаёт и проводит приходный документ (Serializable) через <see cref="ILedgerService"/>.</summary>
    Task<RepresentativeReceipt?> Accept(long id, Guid actor, CancellationToken ct = default);
    Task<RepresentativeReceipt?> Cancel(long id, string reason, Guid actor, CancellationToken ct = default);
}
