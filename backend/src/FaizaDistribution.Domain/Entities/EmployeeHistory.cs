namespace FaizaDistribution.Domain;

/// <summary>Запись истории изменений должности, подразделения, филиала и статуса. Только добавление: изменение и удаление запрещены триггером базы.</summary>
public class EmployeeHistory
{
    public long Id { get; set; }
    public Guid UserId { get; set; }
    /// <summary>position, department, branch, status.</summary>
    public string Kind { get; set; } = "";
    public string? OldValue { get; set; }
    public string? NewValue { get; set; }
    public string? Note { get; set; }
    public DateTime ChangedAt { get; set; } = DateTime.UtcNow;
    public Guid? ChangedBy { get; set; }
}
