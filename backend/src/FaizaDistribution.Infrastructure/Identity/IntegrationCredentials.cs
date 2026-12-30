using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using FaizaDistribution.Domain;

namespace FaizaDistribution.Infrastructure;

/// <summary>Каким секретом подтверждён клиент.</summary>
public enum IntegrationSecretMatch { None, Current, Previous }

/// <summary>
/// F-013 / D-V11-009: учётные данные служебного клиента Integration API.
/// Заголовок: <c>Authorization: Integration &lt;clientId&gt;.&lt;secret&gt;</c>. Секрет — 256 случайных бит,
/// поэтому хранится SHA-256 хеш (как у API-токенов): медленный KDF не нужен, перебор невозможен,
/// а проверка на каждом запросе остаётся дешёвой. Сравнение — за постоянное время.
/// </summary>
public static partial class IntegrationCredentials
{
    public const string Scheme = "Integration";
    public const string ClientPrefix = "fzc_", SecretPrefix = "fzs_";
    public static readonly TimeSpan DefaultRotationWindow = TimeSpan.FromHours(24);
    public static readonly TimeSpan MaxRotationWindow = TimeSpan.FromDays(7);

    [GeneratedRegex("^fzc_[0-9a-f]{20}$")] private static partial Regex ClientIdPattern();
    [GeneratedRegex("^fzs_[0-9a-f]{64}$")] private static partial Regex SecretPattern();

    public static string NewClientId() => ClientPrefix + Convert.ToHexString(RandomNumberGenerator.GetBytes(10)).ToLowerInvariant();
    public static string NewSecret() => SecretPrefix + Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
    public static string Hash(string secret) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(secret)));
    public static string Hint(string secret) => secret[^4..];

    /// <summary>Заголовок адресован этой схеме (разбор значения — в <see cref="TryParse"/>).</summary>
    public static bool HasScheme(string? authorization) =>
        authorization is not null && authorization.StartsWith(Scheme + " ", StringComparison.OrdinalIgnoreCase);

    public static bool TryParse(string? authorization, out string clientId, out string secret)
    {
        clientId = secret = "";
        if (!HasScheme(authorization)) return false;
        var value = authorization![(Scheme.Length + 1)..].Trim();
        var dot = value.IndexOf('.');
        if (dot <= 0) return false;
        var id = value[..dot];
        var key = value[(dot + 1)..];
        if (!ClientIdPattern().IsMatch(id) || !SecretPattern().IsMatch(key)) return false;
        (clientId, secret) = (id, key);
        return true;
    }

    /// <summary>Действующий секрет или прежний внутри окна ротации; отключённый клиент не подтверждается.</summary>
    public static IntegrationSecretMatch Verify(IntegrationClient client, string secret, DateTime now)
    {
        if (!client.Active) return IntegrationSecretMatch.None;
        var presented = Convert.FromHexString(Hash(secret));
        if (Equal(presented, client.SecretHash)) return IntegrationSecretMatch.Current;
        if (client.PreviousSecretHash is { } previous && client.PreviousSecretExpiresAt > now && Equal(presented, previous))
            return IntegrationSecretMatch.Previous;
        return IntegrationSecretMatch.None;
    }

    static bool Equal(byte[] presented, string stored)
    {
        try { return CryptographicOperations.FixedTimeEquals(presented, Convert.FromHexString(stored)); }
        catch (FormatException) { return false; }
    }

    /// <summary>Ротация уже идёт: прежний секрет ещё действует. Третий одновременный секрет не выпускается.</summary>
    public static bool RotationPending(IntegrationClient client, DateTime now) =>
        client.PreviousSecretHash is not null && client.PreviousSecretExpiresAt > now;

    /// <summary>Выпускает новый секрет; прежний действует ещё <paramref name="window"/>. Возвращает открытое значение.</summary>
    public static string Rotate(IntegrationClient client, DateTime now, TimeSpan window)
    {
        if (!client.Active) throw new InvalidOperationException("Client is deactivated.");
        if (RotationPending(client, now)) throw new InvalidOperationException("Rotation is already pending.");
        if (window <= TimeSpan.Zero || window > MaxRotationWindow) throw new ArgumentOutOfRangeException(nameof(window));
        var secret = NewSecret();
        client.PreviousSecretHash = client.SecretHash;
        client.PreviousSecretExpiresAt = now + window;
        Issue(client, secret, now);
        return secret;
    }

    /// <summary>Досрочно отзывает прежний секрет (клиент уже перешёл на новый).</summary>
    public static void FinishRotation(IntegrationClient client)
    {
        client.PreviousSecretHash = null;
        client.PreviousSecretExpiresAt = null;
    }

    public static void Deactivate(IntegrationClient client, DateTime now)
    {
        client.Active = false;
        client.DeactivatedAt = now;
        FinishRotation(client);
    }

    public static void Issue(IntegrationClient client, string secret, DateTime now)
    {
        client.SecretHash = Hash(secret);
        client.SecretHint = Hint(secret);
        client.SecretIssuedAt = now;
    }
}

/// <summary>Области доступа служебного клиента. Маршрут без известной области закрыт.</summary>
public static class IntegrationScopes
{
    public const string ContractRead = "contract:read", CounterpartiesWrite = "counterparties:write", SettlementsWrite = "settlements:write",
        PaymentsRead = "payments:read", EventsRead = "events:read", ExchangesRead = "exchanges:read", AcknowledgementsWrite = "acknowledgements:write";

    public static readonly string[] All = [ContractRead, CounterpartiesWrite, SettlementsWrite, PaymentsRead, EventsRead, ExchangesRead, AcknowledgementsWrite];

    const string Root = "/api/integration/v1";

    /// <summary>Область, требуемая для метода и пути; null — клиенту маршрут недоступен.</summary>
    public static string? Required(string method, string? path)
    {
        var p = (path ?? "").TrimEnd('/');
        if (!p.StartsWith(Root + "/", StringComparison.OrdinalIgnoreCase)) return null;
        var tail = p[(Root.Length + 1)..].ToLowerInvariant();
        return (method.ToUpperInvariant(), tail) switch
        {
            ("GET", "contract") => ContractRead,
            ("POST", "counterparties") => CounterpartiesWrite,
            ("POST", "settlements") => SettlementsWrite,
            ("GET", "payments") => PaymentsRead,
            ("GET", "events") => EventsRead,
            ("GET", "exchanges") => ExchangesRead,
            var (verb, route) => Parameterised(verb, route.Split('/')),
        };
    }

    // Пути с параметром разбираются по сегментам: лишний или пустой сегмент закрывает маршрут.
    static string? Parameterised(string method, string[] parts) => (method, parts) switch
    {
        ("PUT", ["counterparties", { Length: > 0 }]) => CounterpartiesWrite,
        ("GET", ["events", var id]) when Guid.TryParse(id, out _) => EventsRead,
        ("POST", ["events", var id, "acknowledgement"]) when Guid.TryParse(id, out _) => AcknowledgementsWrite,
        _ => null,
    };

    /// <summary>Проверяет и упорядочивает набор областей; null — пусто или есть неизвестная область.</summary>
    public static string[]? Normalize(IEnumerable<string?>? scopes)
    {
        var list = (scopes ?? []).Select(s => s?.Trim().ToLowerInvariant() ?? "").Distinct().ToArray();
        if (list.Length == 0 || list.Any(s => !All.Contains(s))) return null;
        return [.. All.Where(list.Contains)];
    }
}

/// <summary>Индивидуальный лимит клиента (запросов в минуту) — фиксированное окно в памяти процесса.</summary>
public sealed class IntegrationClientThrottle
{
    readonly ConcurrentDictionary<long, (long Window, int Count)> windows = new();

    public bool TryAcquire(long clientId, int permitsPerMinute, DateTime now)
    {
        var window = now.Ticks / TimeSpan.TicksPerMinute;
        var state = windows.AddOrUpdate(clientId, _ => (window, 1), (_, s) => s.Window == window ? (window, s.Count + 1) : (window, 1));
        return state.Count <= permitsPerMinute;
    }
}

/// <summary>Не более одной записи об отказе на клиента и причину в минуту: перебор секрета не раздувает журнал.</summary>
public sealed class IntegrationDenialWindow
{
    readonly ConcurrentDictionary<(long Client, string Reason), long> windows = new();

    public bool TryRecord(long clientId, string reason, DateTime now)
    {
        var window = now.Ticks / TimeSpan.TicksPerMinute;
        while (true)
        {
            if (!windows.TryGetValue((clientId, reason), out var last))
            {
                if (windows.TryAdd((clientId, reason), window)) return true;
            }
            else if (last == window) return false;
            else if (windows.TryUpdate((clientId, reason), window, last)) return true;
        }
    }
}
