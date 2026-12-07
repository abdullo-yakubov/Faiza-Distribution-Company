namespace FaizaDistribution.Domain;

public class FinancialPeriod
{
    public long Id { get; set; }
    public long? BranchId { get; set; }
    public string Kind { get; set; } = "custom";
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    public string Status { get; set; } = "closed";
    public Guid ClosedBy { get; set; }
    public DateTime ClosedAt { get; set; } = DateTime.UtcNow;
    public string? ClosingNote { get; set; }
    public Guid? ReopenedBy { get; set; }
    public DateTime? ReopenedAt { get; set; }
    public string? ReopenReason { get; set; }
}
