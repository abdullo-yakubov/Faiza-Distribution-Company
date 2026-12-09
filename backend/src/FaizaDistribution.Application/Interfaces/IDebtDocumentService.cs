using FaizaDistribution.Domain;

namespace FaizaDistribution.Application;

/// <summary>
/// Филиалы, видимые текущему сотруднику (null — без ограничений). Вычисляется вызывающим слоем лениво,
/// в той же точке транзакции, что и раньше в endpoint, чтобы порядок чтений и блокировок не менялся.
/// </summary>
public delegate Task<long[]?> BranchScopeProvider(CancellationToken ct);

/// <summary>
/// F-024: ручные задолженности (/api/settlements): создание, ответственный, отмена и погашение платежом.
/// Логика перенесена из SettlementEndpoints без изменения поведения. Ошибки — <see cref="BusinessException"/>
/// с прежними текстами и кодами; null — объект не найден или вне филиала (endpoint отвечает 404).
/// </summary>
public interface IDebtDocumentService
{
    Task<FinanceResult<Settlement>> Create(SettlementInput input, Guid actor, BranchScopeProvider branches, CancellationToken ct = default);
    Task<Settlement?> ChangeResponsible(long id, Guid? responsibleId, Guid actor, BranchScopeProvider branches, CancellationToken ct = default);
    Task<Settlement?> Cancel(long id, string reason, Guid actor, BranchScopeProvider branches, CancellationToken ct = default);
    /// <summary>Погашение задолженности проведённым кассовым документом (Serializable, порядок блокировок: операция → задолженность).</summary>
    Task<Settlement?> Allocate(long id, PaymentAllocationInput input, Guid actor, BranchScopeProvider branches, CancellationToken ct = default);
}
