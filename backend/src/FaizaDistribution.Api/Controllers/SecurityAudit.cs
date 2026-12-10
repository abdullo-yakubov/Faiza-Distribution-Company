namespace FaizaDistribution.Api;

/// <summary>V11 (агент безопасности): читаемые названия событий журнала для ИИ и интеграционных клиентов.</summary>
public static partial class ApiEndpoints
{
    internal static readonly Dictionary<string, string> SecurityAuditActions = new()
    {
        ["assistant_refused"] = "Ассистент отклонил запрос",
        ["user_roles_changed"] = "Изменены роли сотрудника",
        ["user_role_change_denied"] = "Отказано в назначении ролей",
        ["user_modify_denied"] = "Отказано в изменении учётной записи",
        ["integration_client_created"] = "Создан интеграционный клиент",
        ["integration_client_rotated"] = "Выпущен новый секрет интеграционного клиента",
        ["integration_client_rotation_finished"] = "Старый секрет интеграционного клиента отозван",
        ["integration_client_deactivated"] = "Интеграционный клиент отключён",
        ["integration_client_call"] = "Обращение интеграционного клиента",
        ["integration_client_denied"] = "Отказ интеграционному клиенту",
    };

    internal static readonly Dictionary<string, string> SecurityAuditEntities = new()
    {
        ["assistant"] = "ИИ-ассистент",
        ["integration_client"] = "Интеграционный клиент",
    };
}
