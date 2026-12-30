namespace FaizaDistribution.Domain;

/// <summary>
/// Ответ внешней системы (1С) о загрузке события проведения: принято с её номером или отклонено с причиной.
/// События неизменяемы, поэтому состояние обмена хранится здесь; кассовый документ ответ не меняет.
/// </summary>
public class IntegrationAcknowledgement
{
    public long Id { get; set; }
    public string System { get; set; } = "";
    public Guid EventId { get; set; }
    /// <summary>accepted или rejected. Принятое окончательно, отклонённое можно заменить новым ответом.</summary>
    public string Status { get; set; } = "";
    public string? ExternalNumber { get; set; }
    public string? Error { get; set; }
    public Guid CreatedBy { get; set; }
    public DateTime AcknowledgedAt { get; set; } = DateTime.UtcNow;
}
