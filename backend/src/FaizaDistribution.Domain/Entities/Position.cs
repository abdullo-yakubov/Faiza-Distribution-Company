namespace FaizaDistribution.Domain;

public class Position
{
    public long Id { get; set; }
    public string Code { get; set; } = "";
    public string Title { get; set; } = "";
    public long DepartmentId { get; set; }
    public bool Active { get; set; } = true;
}
