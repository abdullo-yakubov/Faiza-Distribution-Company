namespace FaizaDistribution.Application;

public interface ICashReconciliationService
{
    Task<CashReconciliationReport> Reconcile(long cashboxId, DateOnly from, DateOnly to, CancellationToken cancellationToken = default);
}
