namespace FaizaDistribution.Api;

/// <summary>
/// Роли ERP V10.1 (D-011). Сотрудник только с ERP-ролями работает лишь с разделами дистрибуции:
/// AccessMiddleware запрещает ему кассу, банк, задолженности, отчёты, аудит и администрирование,
/// даже если для определения филиала ему назначена касса. Права внутри дистрибуции — в DistributionApi.
/// </summary>
public static class ErpRoles
{
    public const string Storekeeper = "storekeeper", SalesRep = "sales_rep", Logistician = "logistician", Marketer = "marketer";

    public static readonly string[] All = [Storekeeper, SalesRep, Logistician, Marketer];

    /// <summary>Роли V8.1, которым доступны кассовые и финансовые разделы (каждый маршрут проверяет их сам).</summary>
    public static readonly string[] Core = ["admin", "accountant", "cashier", "manager", "auditor"];

    /// <summary>Названия для первичного заполнения справочника ролей.</summary>
    public static readonly (string Code, string Name)[] Seed =
    [
        ("admin", "Администратор"), ("accountant", "Бухгалтер"), ("manager", "Руководитель"), ("auditor", "Аудитор"), ("cashier", "Кассир"),
        (Storekeeper, "Кладовщик"), (SalesRep, "Торговый представитель"), (Logistician, "Логист"), (Marketer, "Маркетолог"),
    ];

    /// <summary>Маршруты, открытые сотруднику только с ERP-ролями. Остальное — 403 erp_scope.</summary>
    static readonly string[] AllowedPrefixes =
    [
        "/api/auth", "/api/time", "/api/notifications", "/api/distribution", "/api/currencies", "/api/branches", "/api/roles", "/api/analytics/distribution",
    ];

    /// <summary>Справочники, которые оболочка интерфейса читает при входе; только чтение.</summary>
    static readonly string[] AllowedReads = ["/api/settings", "/api/counterparties"];

    public static bool ErpOnly(IReadOnlyCollection<string> roles) => roles.Count > 0 && !roles.Any(Core.Contains);

    public static bool Allows(PathString path, string method)
    {
        if (AllowedPrefixes.Any(p => path.StartsWithSegments(p, StringComparison.OrdinalIgnoreCase))) return true;
        // V10.1.2: собственный профиль и фото (V10.1.1) доступны каждому сотруднику, в том числе с одними ERP-ролями.
        if (path.StartsWithSegments("/api/profile", StringComparison.OrdinalIgnoreCase)) return true;
        if (method is not ("GET" or "HEAD")) return false;
        return AllowedReads.Any(p => path.Equals(p, StringComparison.OrdinalIgnoreCase)) || IsColleaguePhoto(path);
    }

    /// <summary>Только GET /api/users/{guid}/avatar: остальной справочник сотрудников ERP-ролям закрыт.</summary>
    static bool IsColleaguePhoto(PathString path)
    {
        var parts = (path.Value ?? "").Trim('/').Split('/');
        return parts.Length == 4 && parts[0].Equals("api", StringComparison.OrdinalIgnoreCase) && parts[1].Equals("users", StringComparison.OrdinalIgnoreCase)
            && Guid.TryParse(parts[2], out _) && parts[3].Equals("avatar", StringComparison.OrdinalIgnoreCase);
    }
}
