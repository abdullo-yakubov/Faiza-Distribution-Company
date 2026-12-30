using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using FaizaDistribution.Application;
using FaizaDistribution.Domain;

namespace FaizaDistribution.Infrastructure;

public sealed record IntegrationAckData(string Status, string? ExternalNumber, string? Error);

public enum IntegrationAckDecision { Create, Replay, Replace, Conflict }

/// <summary>Правила обмена без обращения к базе.</summary>
public static class IntegrationRules
{
    public const string Accepted = "accepted", Rejected = "rejected", Waiting = "waiting";
    public const string StateOk = "ok", StateErrors = "errors", StateOffline = "offline", StateNotConfigured = "not_configured";
    public static readonly TimeSpan OfflineAfter = TimeSpan.FromHours(24);

    // Причины отказа во входе в столбце Reason журнала: по ним сводка отличает их от отказа по области доступа.
    public const string InvalidSecretReason = "Неверный или отозванный секрет";
    public const string ClientDeactivatedReason = "Клиент отключён";
    public const string ServiceUserInactiveReason = "Служебный сотрудник отключён";
    public static readonly string[] AuthFailureReasons = [InvalidSecretReason, ClientDeactivatedReason, ServiceUserInactiveReason];

    /// <summary>SHA-256 от JSON данных запроса: повтор с теми же данными узнаётся по совпадению.</summary>
    public static string PayloadHash(object payload) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(payload))));

    public static (string System, string ExternalId) Key(string? system, string? externalId)
    {
        var s = system?.Trim().ToLowerInvariant();
        if (s is null || !Regex.IsMatch(s, "^[a-z0-9_-]{1,30}$")) throw new BusinessException("Код системы — латиница, цифры, «-», «_» (до 30 символов).", 400);
        var e = externalId?.Trim();
        if (string.IsNullOrEmpty(e) || e.Length > 100 || e.Contains('\0')) throw new BusinessException("Внешний идентификатор — от 1 до 100 символов.", 400);
        return (s, e);
    }

    /// <summary>
    /// externalId из неразобранного адреса запроса. Маршрутизация оставляет «%2F» закодированным и не отличает его от
    /// «%252F», поэтому сегмент декодируется один раз из исходной строки. Любой другой вид адреса — отказ.
    /// </summary>
    public static bool TryExternalIdFromTarget(string? rawTarget, out string externalId)
    {
        externalId = "";
        if (string.IsNullOrEmpty(rawTarget)) return false;
        var query = rawTarget.IndexOf('?');
        var parts = (query < 0 ? rawTarget : rawTarget[..query]).TrimEnd('/').Split('/');
        if (parts.Length < 2 || !parts[^2].Equals("counterparties", StringComparison.OrdinalIgnoreCase) || parts[^1] is "" or "." or "..") return false;
        externalId = Uri.UnescapeDataString(parts[^1]);
        return true;
    }

    /// <summary>Проверяет ответ и отбрасывает поле, не относящееся к его статусу.</summary>
    public static IntegrationAckData Acknowledgement(string? status, string? externalNumber, string? error)
    {
        var value = status?.Trim().ToLowerInvariant();
        if (value == Accepted) return new(Accepted, Required(externalNumber, 100, "Для принятого документа укажите externalNumber — номер документа в 1С (до 100 символов)."), null);
        if (value == Rejected) return new(Rejected, null, Required(error, 1000, "Для отклонённого документа укажите error — причину отказа (до 1000 символов)."));
        throw new BusinessException("Статус подтверждения: accepted или rejected.", 400);
    }

    static string Required(string? value, int max, string message)
    {
        var text = value?.Trim();
        if (string.IsNullOrEmpty(text) || text.Length > max || text.Contains('\0')) throw new BusinessException(message, 400);
        return text;
    }

    public static IntegrationAckDecision Decide(IntegrationAckData? current, IntegrationAckData next)
    {
        if (current is null) return IntegrationAckDecision.Create;
        if (current == next) return IntegrationAckDecision.Replay;
        return current.Status == Rejected ? IntegrationAckDecision.Replace : IntegrationAckDecision.Conflict;
    }

    /// <summary>Отказ во входе актуален, пока после него не было успешного обмена.</summary>
    public static bool AuthFailureActive(DateTime? failureAt, DateTime? lastSuccessAt) =>
        failureAt is { } at && (lastSuccessAt is null || at > lastSuccessAt);

    public static string State(bool configured, DateTime? lastActiveSuccessAt, bool authFailureActive, int rejected, DateTime now)
    {
        if (!configured) return StateNotConfigured;
        if (authFailureActive || lastActiveSuccessAt is null || now - lastActiveSuccessAt > OfflineAfter) return StateOffline;
        return rejected > 0 ? StateErrors : StateOk;
    }
}
