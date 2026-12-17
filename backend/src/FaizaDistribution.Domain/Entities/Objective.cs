namespace FaizaDistribution.Domain;

/// <summary>Strategic or departmental objective with a measurable target.</summary>
public class Objective
{
    public long Id { get; set; }
    public string Title { get; set; } = "";
    public string Level { get; set; } = "company";
    public long? DepartmentId { get; set; }
    public Guid OwnerUserId { get; set; }
    public string Unit { get; set; } = "";
    public decimal Target { get; set; }
    public decimal Current { get; set; }
    public DateOnly DueDate { get; set; }
    public string Status { get; set; } = "active";
    public Guid CreatedBy { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
