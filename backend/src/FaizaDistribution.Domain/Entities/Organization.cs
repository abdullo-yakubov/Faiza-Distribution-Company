namespace FaizaDistribution.Domain;

public class Organization
{
    public int Id { get; set; } = 1;
    public string Name { get; set; } = "ООО «Фаиза»";
    public string Currency { get; set; } = "TJS";
    public string TimeZone { get; set; } = "Asia/Dushanbe";
    public decimal? ApprovalThreshold { get; set; }
    // V11 (F-002): межкассовый перевод от этой суммы проводится только после согласования; null — порог не задан.
    public decimal? TransferApprovalThreshold { get; set; }
    public int IdleLockMinutes { get; set; } = 3;
    public int SessionAbsoluteHours { get; set; } = 12;
}
