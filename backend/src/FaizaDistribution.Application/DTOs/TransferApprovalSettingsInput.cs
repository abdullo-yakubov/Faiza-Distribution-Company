namespace FaizaDistribution.Application;

/// <summary>Порог согласования межкассовых переводов; null — порог отключён.</summary>
public sealed record TransferApprovalSettingsInput(decimal? Threshold);
