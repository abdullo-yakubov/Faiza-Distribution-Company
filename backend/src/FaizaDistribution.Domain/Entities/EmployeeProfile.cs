namespace FaizaDistribution.Domain;

/// <summary>
/// Кадровая карточка сотрудника (V11, раздел «Кадры»), связь 1:1 с <see cref="User"/>. Паспорт, ИНН и оклад хранятся
/// только в зашифрованном виде (ASP.NET Data Protection); открытые значения в базе не сохраняются. Карточки не удаляются:
/// увольнение меняет <see cref="EmploymentStatus"/>.
/// </summary>
public class EmployeeProfile
{
    public Guid UserId { get; set; }
    public DateOnly? BirthDate { get; set; }
    public string? Phone { get; set; }
    public string? Phone2 { get; set; }
    public string? PersonalEmail { get; set; }
    public string? Address { get; set; }
    public string? EmergencyName { get; set; }
    public string? EmergencyPhone { get; set; }
    public string? EmergencyRelation { get; set; }
    public string? PassportProtected { get; set; }
    public string? TaxIdProtected { get; set; }
    public string? SalaryProtected { get; set; }
    public string? Position { get; set; }
    public string? Department { get; set; }
    public long? BranchId { get; set; }
    public DateOnly? HireDate { get; set; }
    public string ContractType { get; set; } = "permanent";
    public string EmploymentStatus { get; set; } = "active";
    public DateOnly? DismissalDate { get; set; }
    public string? DismissalReason { get; set; }
    /// <summary>Образование и опыт работы: массивы JSON, проверенные при записи.</summary>
    public string Education { get; set; } = "[]";
    public string Experience { get; set; } = "[]";
    public string? Skills { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public Guid? UpdatedBy { get; set; }
}
