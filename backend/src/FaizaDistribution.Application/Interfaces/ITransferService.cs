using FaizaDistribution.Domain;

namespace FaizaDistribution.Application;

/// <summary>Результат межкассового перевода. Replayed — повтор запроса с тем же ключом идемпотентности (или того же решения).</summary>
public sealed record TransferResult(CashTransfer Transfer, bool Replayed);

/// <summary>
/// Межкассовый перевод: расходный документ в кассе-отправителе и приходный в кассе-получателе в одной транзакции.
/// V11 (F-002): перевод от порога создаётся черновиком и проводится только после независимого согласования.
/// </summary>
public interface ITransferService
{
    Task<TransferResult> Create(CashTransferInput input, Guid userId, CancellationToken cancellationToken = default);
    Task<TransferResult> Approve(long transferId, string? comment, Guid approverId, CancellationToken cancellationToken = default);
    Task<TransferResult> Reject(long transferId, string? reason, Guid approverId, CancellationToken cancellationToken = default);
}
