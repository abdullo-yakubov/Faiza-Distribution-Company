namespace FaizaDistribution.Application;

/// <summary>Экран «Обмен с 1С» для сотрудников: только чтение, только доступные сотруднику кассы.</summary>
public interface IExchangeOverviewService
{
    Task<ExchangeSummary> Summary(Guid actor, ExchangeFilter filter, CancellationToken ct = default);
    Task<ExchangeDocumentPage> Documents(Guid actor, ExchangeFilter filter, string? status, int? page, int? pageSize, CancellationToken ct = default);
    /// <summary>Все документы отбора для выгрузки; больше maxRows — BusinessException 413.</summary>
    Task<IReadOnlyList<ExchangeDocument>> Export(Guid actor, ExchangeFilter filter, string? status, int maxRows, CancellationToken ct = default);
}
