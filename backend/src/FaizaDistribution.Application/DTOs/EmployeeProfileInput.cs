namespace FaizaDistribution.Application;

/// <summary>
/// Изменение кадровой карточки. Паспорт, ИНН и оклад: null — не менять, пустая строка — очистить, иначе новое значение
/// (клиент не получает эти поля, пока пользователь не нажмёт «Показать»).
/// </summary>
public sealed record EmployeeProfileInput(
    DateOnly? BirthDate, string? Phone, string? Phone2, string? PersonalEmail, string? Address,
    string? EmergencyName, string? EmergencyPhone, string? EmergencyRelation,
    string? Passport, string? TaxId, string? Salary,
    string? Position, string? Department, long? BranchId, DateOnly? HireDate, string? ContractType, string? EmploymentStatus,
    DateOnly? DismissalDate, string? DismissalReason,
    List<EmployeeEducationEntry>? Education, List<EmployeeExperienceEntry>? Experience, string? Skills);
