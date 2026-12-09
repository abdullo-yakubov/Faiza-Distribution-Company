using System.Text.RegularExpressions;

namespace FaizaDistribution.Infrastructure.Observability;

/// <summary>
/// Correlation id of one HTTP request (F-034). A client value is accepted only in a strict safe format,
/// otherwise a new id is generated: the value ends up in logs and audit rows, so it must not carry
/// arbitrary text (log injection, oversized values).
/// </summary>
public static partial class CorrelationId
{
    public const string Header = "X-Correlation-Id";

    [GeneratedRegex("^[A-Za-z0-9._:-]{8,64}$", RegexOptions.CultureInvariant)]
    private static partial Regex SafeFormat();

    public static bool IsSafe(string? value) => value is not null && SafeFormat().IsMatch(value);

    public static string Resolve(string? incoming) => IsSafe(incoming) ? incoming! : NewId();

    public static string NewId() => Guid.NewGuid().ToString("N");
}
