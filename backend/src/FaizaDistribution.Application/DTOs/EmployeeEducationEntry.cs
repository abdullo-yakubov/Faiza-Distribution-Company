namespace FaizaDistribution.Application;

/// <summary>Запись об образовании в резюме сотрудника.</summary>
public sealed record EmployeeEducationEntry(string? Institution, string? Specialty, int? YearFrom, int? YearTo);
