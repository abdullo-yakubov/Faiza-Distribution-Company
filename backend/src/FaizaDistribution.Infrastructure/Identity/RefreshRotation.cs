using FaizaDistribution.Domain;

namespace FaizaDistribution.Infrastructure;

/// <summary>Результат проверки предъявленного refresh-токена.</summary>
public enum RefreshVerdict
{
    /// <summary>Токен действует: выдаётся новая пара, старый токен отзывается (ротация).</summary>
    Rotate,
    /// <summary>
    /// Токен только что заменён параллельным запросом другой вкладки того же браузера. Новые токены не выдаются
    /// (ответ 409 refresh_superseded), семейство сеанса не отзывается: клиент повторяет запрос с актуальной cookie.
    /// </summary>
    Superseded,
    /// <summary>Повтор отозванного токена вне окна гонки: признак кражи, отзываются все сеансы сотрудника.</summary>
    Reuse,
}

/// <summary>
/// F-009 / D-V11-005: правила ротации refresh-токена при параллельных запросах из нескольких вкладок.
/// Основная защита — на клиенте: вкладки обновляют сеанс по очереди (Web Locks / блокировка в localStorage),
/// поэтому браузер не отправляет уже заменённую cookie. Окно гонки на сервере — дополнительная, по умолчанию
/// выключенная мера (<c>Security:RefreshRaceGraceSeconds</c>, 0–60 с). Оно не ослабляет обнаружение повтора:
/// в окне сервер не выдаёт токенов, а лишь не завершает сеанс; токен, отозванный выходом или отзывом сеанса
/// (без преемника), в окно не попадает; после окна повтор отзывает все сеансы сотрудника.
/// </summary>
public static class RefreshRotation
{
    /// <summary>По умолчанию окна нет: повтор заменённого токена сразу считается кражей (поведение V10).</summary>
    public static readonly TimeSpan DefaultGrace = TimeSpan.Zero;

    /// <summary>Верхняя граница окна: более длинное окно уже маскировало бы повтор украденного токена.</summary>
    public static readonly TimeSpan MaxGrace = TimeSpan.FromSeconds(60);

    public static TimeSpan Grace(int? seconds) =>
        seconds is null ? DefaultGrace : TimeSpan.FromSeconds(Math.Clamp(seconds.Value, 0, (int)MaxGrace.TotalSeconds));

    public static RefreshVerdict Classify(RefreshToken token, DateTime now, TimeSpan grace)
    {
        if (token.RevokedAt is null) return RefreshVerdict.Rotate;
        var rotated = token.ReplacedBy is not null;
        var age = now - token.RevokedAt.Value;
        return rotated && grace > TimeSpan.Zero && age >= TimeSpan.Zero && age <= grace ? RefreshVerdict.Superseded : RefreshVerdict.Reuse;
    }
}
