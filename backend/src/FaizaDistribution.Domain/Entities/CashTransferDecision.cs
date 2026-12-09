namespace FaizaDistribution.Domain;

/// <summary>История решений по межкассовому переводу: отправка, согласование (уровень), отклонение.</summary>
public class CashTransferDecision
{
    public long Id { get; set; }
    public long TransferId { get; set; }
    public string Action { get; set; } = "";
    public Guid ActorId { get; set; }
    public string? Reason { get; set; }
    public decimal Amount { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
