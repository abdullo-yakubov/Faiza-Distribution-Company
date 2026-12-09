namespace FaizaDistribution.Domain;

public class CashTransfer
{
    public long Id { get; set; }
    public long SourceCashboxId { get; set; }
    public long TargetCashboxId { get; set; }
    public DateOnly Date { get; set; }
    public decimal Amount { get; set; }
    public string Description { get; set; } = "";
    public Guid RequestKey { get; set; } = Guid.NewGuid();
    public Guid CreatedBy { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public long? SourceOperationId { get; set; }
    public long? TargetOperationId { get; set; }
    public string? Number { get; set; }
    // V11 (F-002): черновик перевода от порога ждёт независимого согласования; остатки меняет только проведение.
    public string Status { get; set; } = "posted";
    public int RequiredApprovals { get; set; }
    public Guid? DecidedBy { get; set; }
    public DateTime? DecidedAt { get; set; }
    public string? RejectionReason { get; set; }
}
