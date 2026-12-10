namespace FaizaDistribution.Application;

/// <summary>Отпуск сотрудника: vacation, sick или unpaid.</summary>
public sealed record EmployeeLeaveInput(string? Kind, DateOnly StartDate, DateOnly EndDate, string? Note);
