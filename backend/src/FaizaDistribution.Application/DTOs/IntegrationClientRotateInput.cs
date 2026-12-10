namespace FaizaDistribution.Application;

/// <summary>F-013: ротация секрета; прежний секрет действует ещё WindowHours часов (1-168, по умолчанию 24).</summary>
public sealed record IntegrationClientRotateInput(int? WindowHours);
