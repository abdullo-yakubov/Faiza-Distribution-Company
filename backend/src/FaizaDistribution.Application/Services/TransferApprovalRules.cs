using FaizaDistribution.Domain;

namespace FaizaDistribution.Application;

/// <summary>Как поступить с новым межкассовым переводом.</summary>
public enum TransferRoute
{
    /// <summary>Провести сразу (ниже порога, согласование не требуется).</summary>
    Direct,
    /// <summary>Создать черновик и ждать независимого согласования.</summary>
    Approval,
    /// <summary>Политика расходов требует согласования, а клиент просит прямое проведение: 409, ничего не создаётся.</summary>
    Blocked
}

/// <summary>
/// Правила согласования межкассовых переводов (V11, F-002): черновик → согласование → проведение.
/// Остатки меняет только проведение; согласующий не может быть автором перевода.
/// </summary>
public static class TransferApprovalRules
{
    public const string Pending = "pending_approval", Posted = "posted", Rejected = "rejected";
    public const int MaxLevels = 3;
    public static readonly string[] Statuses = [Pending, Posted, Rejected];

    /// <summary>
    /// Перевод от порога организации всегда уходит на согласование. Если порог не достигнут, но политика согласования
    /// расходов кассы-отправителя требует уровней, прямое проведение запрещено (прежнее поведение V10) —
    /// автор должен явно отправить перевод на согласование.
    /// </summary>
    public static TransferRoute Route(decimal amount, decimal? threshold, int policyLevels, bool submitForApproval) =>
        submitForApproval || threshold is > 0 && amount >= threshold.Value ? TransferRoute.Approval
        : policyLevels > 0 ? TransferRoute.Blocked
        : TransferRoute.Direct;

    /// <summary>Число независимых согласующих: не меньше одного, не больше <see cref="MaxLevels"/>.</summary>
    public static int RequiredApprovals(int policyLevels) => Math.Clamp(policyLevels, 1, MaxLevels);

    /// <summary>Решение принимает другой сотрудник: самосогласование и самоотклонение запрещены.</summary>
    public static bool CanDecide(Guid authorId, Guid actorId) => actorId != Guid.Empty && authorId != actorId;

    /// <summary>Перевод проводится, когда число согласований (с учётом текущего) достигло требуемого.</summary>
    public static bool ReadyToPost(int validApprovals, int requiredApprovals) => validApprovals >= Math.Max(1, requiredApprovals);

    /// <summary>Проверка комментария решения. Для отклонения причина обязательна.</summary>
    public static string? ValidateReason(string? reason, bool required)
    {
        var value = reason?.Trim();
        if (required && string.IsNullOrEmpty(value)) return "Укажите причину отклонения (до 500 символов).";
        if (value is { Length: > 500 } || value?.Contains('\0') == true) return "Комментарий длиннее 500 символов.";
        return null;
    }

    /// <summary>
    /// Допустимые переходы статуса: только черновик на согласовании становится проведённым или отклонённым.
    /// Проведённый и отклонённый переводы окончательны (исправление — сторно), возврата в черновик нет.
    /// </summary>
    public static bool CanTransition(string? from, string to) =>
        from == Pending && to is Posted or Rejected;

    /// <summary>Порог: пусто (отключён) или корректная положительная сумма.</summary>
    public static bool ValidThreshold(decimal? threshold) => threshold is null || Money.IsValid(threshold.Value);
}
