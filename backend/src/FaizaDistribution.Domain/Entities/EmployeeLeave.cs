namespace FaizaDistribution.Domain;

/// <summary>Отпуск, больничный или отпуск без содержания (vacation, sick, unpaid).</summary>
public class EmployeeLeave
{
    public long Id { get; set; }
    public Guid UserId { get; set; }
    public string Kind { get; set; } = "vacation";
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    public string? Note { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public Guid? CreatedBy { get; set; }
}
