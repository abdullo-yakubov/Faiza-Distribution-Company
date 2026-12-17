namespace FaizaDistribution.Domain;

/// <summary>Current place of an employee in the structure. One row per user; history lives in the audit journal.</summary>
public class OrgAssignment
{
    public Guid UserId { get; set; }
    public long DepartmentId { get; set; }
    public long? PositionId { get; set; }
    public Guid? ManagerId { get; set; }
    public Guid UpdatedBy { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
