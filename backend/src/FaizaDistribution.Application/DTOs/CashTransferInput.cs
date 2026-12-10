namespace FaizaDistribution.Application;

/// <summary>SubmitForApproval (V11, F-002) — создать черновик перевода для независимого согласования вместо прямого проведения.</summary>
public sealed record CashTransferInput(long SourceCashboxId, long TargetCashboxId, DateOnly Date, decimal Amount, string? Description, Guid RequestKey, bool SubmitForApproval = false);
