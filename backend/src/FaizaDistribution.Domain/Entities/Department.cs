namespace FaizaDistribution.Domain;

/// <summary>Organizational unit. <see cref="ParentId"/> builds the structure tree.</summary>
public class Department
{
    public long Id { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public long? ParentId { get; set; }
    public long? BranchId { get; set; }
    public bool Active { get; set; } = true;
}
