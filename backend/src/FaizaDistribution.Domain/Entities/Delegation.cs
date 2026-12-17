namespace FaizaDistribution.Domain;

/// <summary>Temporary hand-over of one permission. It expires by itself and never exceeds the delegator's own rights.</summary>
public class Delegation
{
    public long Id { get; set; }
    public Guid FromUserId { get; set; }
    public Guid ToUserId { get; set; }
    public string Permission { get; set; } = "";
    public long? BranchId { get; set; }
    public DateTime StartsAt { get; set; }
    public DateTime EndsAt { get; set; }
    public string Reason { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? RevokedAt { get; set; }
    public Guid? RevokedBy { get; set; }
}
