namespace FaizaDistribution.Application;

/// <summary>Ответ внешней системы о загрузке события: accepted с номером документа или rejected с причиной.</summary>
public sealed record IntegrationAcknowledgementInput(string? System, string? Status, string? ExternalNumber, string? Error);
