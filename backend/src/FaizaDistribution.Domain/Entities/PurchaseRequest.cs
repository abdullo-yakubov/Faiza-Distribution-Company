namespace FaizaDistribution.Domain;

/// <summary>Internal request to buy something. It is approved before a purchase order is placed and moves no money or stock.</summary>
public class PurchaseRequest
{
    public long Id { get; set; }
    public string Number { get; set; } = "";
    public long BranchId { get; set; }
    public string Title { get; set; } = "";
    public string? Justification { get; set; }
    public decimal Amount { get; set; }
    public long? SupplierId { get; set; }
    public DateOnly? NeededBy { get; set; }
    public string Status { get; set; } = "draft";
    public Guid CreatedBy { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public Guid? DecidedBy { get; set; }
    public DateTime? DecidedAt { get; set; }
    public string? DecisionNote { get; set; }
    public Guid? DelegatedFrom { get; set; }
    public Guid RequestKey { get; set; } = Guid.NewGuid();
    public int Version { get; set; } = 1;
}
