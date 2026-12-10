namespace FaizaDistribution.Application;

/// <summary>Запись об опыте работы в резюме сотрудника.</summary>
public sealed record EmployeeExperienceEntry(string? Company, string? Position, int? YearFrom, int? YearTo);
