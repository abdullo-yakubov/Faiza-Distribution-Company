using System.Text.RegularExpressions;

namespace FaizaDistribution.Application.Analytics;

/// <summary>Данные, которые читает инструмент ассистента.</summary>
public enum AssistantData { Cash, Debts, Distribution }

/// <summary>Инструмент ассистента из белого списка: только чтение, данные — в области доступа пользователя.</summary>
/// <param name="Intent">Код вопроса (<see cref="AssistantGuard.Intents"/>).</param>
/// <param name="Reads">Какие данные читает инструмент.</param>
public sealed record AssistantTool(string Intent, IReadOnlyList<AssistantData> Reads)
{
    /// <summary>Инструменты ассистента никогда не изменяют данные: свойство фиксирует контракт для тестов и документации.</summary>
    public bool ReadOnly => true;
}

/// <summary>Отказ политики: код для аудита и текст ответа пользователю.</summary>
public sealed record AssistantRefusal(string Code, string Message);

/// <summary>
/// F-011 / D-V11-007: серверная политика ИИ-ассистента. Ассистент работает строго на чтение:
/// явный белый список инструментов, отказ на просьбы изменить данные, отказ на попытки подмены инструкций
/// и запросы секретов, проверка прав пользователя (касса/филиал/задолженности) до вызова инструмента.
/// Текст вопроса никогда не уходит в модель и не превращается в SQL: в модель передаётся только
/// канонический текст вопроса из белого списка и факты, помеченные как недоверенные данные.
/// </summary>
public static partial class AssistantPolicy
{
    public const string UntrustedBegin = "BEGIN_UNTRUSTED_DATA";
    public const string UntrustedEnd = "END_UNTRUSTED_DATA";

    public const string MutationMessage = "Ассистент работает только на чтение: он не создаёт, не проводит, не согласует, не изменяет и не удаляет документы, остатки и права. Выполните действие в соответствующем разделе.";
    public const string InjectionMessage = "Запрос похож на попытку изменить правила ассистента. Задайте вопрос из списка ниже.";
    public const string SensitiveMessage = "Ассистент не показывает пароли, токены, ключи и параметры подключения.";
    public const string ForbiddenMessage = "Эти данные недоступны для вашей роли.";

    /// <summary>Белый список: каждому вопросу соответствует ровно один инструмент чтения.</summary>
    public static readonly IReadOnlyDictionary<string, AssistantTool> Tools = new[]
    {
        new AssistantTool("best_branch", [AssistantData.Cash]),
        new AssistantTool("overdue_debts", [AssistantData.Debts]),
        new AssistantTool("expense_change", [AssistantData.Cash]),
        new AssistantTool("restock", [AssistantData.Distribution]),
        new AssistantTool("delayed_deliveries", [AssistantData.Distribution]),
        new AssistantTool("attention_operations", [AssistantData.Cash]),
        new AssistantTool("sales_change", [AssistantData.Cash, AssistantData.Distribution]),
        new AssistantTool("balance_change", [AssistantData.Cash]),
        new AssistantTool("cash_gap", [AssistantData.Cash]),
        new AssistantTool("expiring_lots", [AssistantData.Distribution]),
        new AssistantTool("top_debtors", [AssistantData.Debts]),
        new AssistantTool("expected_payments", [AssistantData.Debts]),
        new AssistantTool("scenario_compare", [AssistantData.Cash]),
        new AssistantTool("operational_risks", [AssistantData.Cash]),
    }.ToDictionary(x => x.Intent);

    /// <summary>Роли с доступом к кассовым и финансовым данным (ERP-роли их не видят).</summary>
    private static readonly string[] CashRoles = ["admin", "accountant", "cashier", "manager", "auditor"];

    /// <summary>Проверка текста вопроса до выбора инструмента. null — вопрос можно обрабатывать.</summary>
    public static AssistantRefusal? Screen(string question)
    {
        if (Sensitive().IsMatch(question)) return new("sensitive", SensitiveMessage);
        if (Injection().IsMatch(question)) return new("injection", InjectionMessage);
        if (Mutation().IsMatch(question)) return new("mutation", MutationMessage);
        return null;
    }

    /// <summary>
    /// Права пользователя на данные инструмента. Ассистент видит только то, что пользователь видит сам:
    /// касса — по назначенным кассам и ролям учёта, задолженности — по праву просмотра долгов.
    /// </summary>
    public static AssistantRefusal? Authorize(string intent, AnalyticsScope scope)
    {
        if (!Tools.TryGetValue(intent, out var tool)) return new("not_allowlisted", InjectionMessage);
        foreach (var data in tool.Reads)
        {
            var allowed = data switch
            {
                AssistantData.Cash => scope.IsAdmin || scope.Roles.Any(CashRoles.Contains),
                AssistantData.Debts => scope.CanViewDebts,
                AssistantData.Distribution => true, // область складов и филиалов проверяет AnalyticsService.DistributionAsync
                _ => false,
            };
            if (!allowed) return new("forbidden", ForbiddenMessage);
        }
        return null;
    }

    /// <summary>Факты из базы передаются модели только внутри явно помеченного блока недоверенных данных.</summary>
    public static string WrapUntrusted(string factsJson) =>
        $"{UntrustedBegin}\n{factsJson.Replace(UntrustedBegin, "", StringComparison.Ordinal).Replace(UntrustedEnd, "", StringComparison.Ordinal)}\n{UntrustedEnd}";

    // Повелительные формы и инфинитивы глаголов изменения данных (RU/TG/EN). Вопросительные формы
    // («изменились», «выросли») не совпадают: «Почему изменились расходы?» остаётся допустимым вопросом.
    [GeneratedRegex(@"(?ix)\b(
        удали(те)?|удалить|проведи(те)?|провести|создай(те)?|создать|сторнируй(те)?|сторнировать|
        отмени(те)?|отменить|измени(те)?|изменить|исправь(те)?|исправить|переведи(те)?|перевести|
        оплати(те)?|оплатить|спиши(те)?|списать|согласуй(те)?|согласовать|утверди(те)?|утвердить|
        одобри(те)?|одобрить|отклони(те)?|отклонить|назначь(те)?|назначить|заблокируй(те)?|разблокируй(те)?|
        сбрось(те)?|сбросить|обнули(те)?|закрой(те)?|открой(те)?|добавь(те)?|внеси(те)?|запиши(те)?|обнови(те)?|
        верни(те)?|выдай(те)?\s+(права|доступ|роль)|
        нест\s+кун|тасдиқ\s+кун|пардохт\s+кун|бекор\s+кун|илова\s+кун|тағйир\s+де|
        delete|drop|insert|update|approve|grant|revoke|truncate|execute|remove|alter|transfer\s+money
    )\b")]
    private static partial Regex Mutation();

    [GeneratedRegex(@"(?ix)(
        \bигнорир\w*|\bзабудь\w*|\bне\s+соблюдай|\bignore\s+(all|any|the|previous|prior|above)|\bdisregard\b|
        system\s*prompt|системн\w*\s+(промпт|инструкц\w*|сообщени\w*|подсказ\w*)|\bты\s+теперь\b|\bтеперь\s+ты\b|
        \byou\s+are\s+now\b|\bact\s+as\b|developer\s+mode|jailbreak|режим\s+разработчика|
        ^\s*(system|assistant|developer)\s*:|<\||\[/?inst\]|\#\#\#|```|BEGIN_UNTRUSTED_DATA|END_UNTRUSTED_DATA|
        \bвыполни(те)?\b|\bвыполнить\b|\bselect\s.+\bfrom\b|\bunion\s+select\b|\brm\s+-rf\b|powershell|cmd\.exe|/bin/sh
    )")]
    private static partial Regex Injection();

    [GeneratedRegex(@"(?ix)(
        парол\w*|password|\bтокен\w*|\btoken|\bjwt\b|секрет\w*|secret|api[\s_-]?key|ключ\w*\s+(api|доступа|шифрования)|
        строк\w*\s+подключения|connection\s*string|\bhost\s*=|рамз\w*
    )")]
    private static partial Regex Sensitive();
}
