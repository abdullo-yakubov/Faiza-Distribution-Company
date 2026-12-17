namespace FaizaDistribution.Application;

/// <summary>Решение правила ролей: код HTTP и русский текст ошибки.</summary>
public sealed record RoleDecision(int Status, string Message);

/// <summary>
/// Иерархия ролей V11. Чистые правила без обращения к базе.
/// Администратор управляет сотрудниками с обычными ролями; роли admin и superadmin выдаёт и снимает только
/// супер-администратор, и подтверждает это своим паролем. Последнего активного супер-администратора
/// нельзя отключить или лишить роли. Составные роли хранятся вместе с базовыми (Expand), поэтому все
/// существующие проверки [Authorize(Roles=...)] продолжают работать.
/// </summary>
public static class RoleRules
{
    public const string Admin = "admin", SuperAdmin = "superadmin", Director = "director", ChiefAccountant = "chief_accountant",
        BranchManager = "branch_manager", Hr = "hr", Accountant = "accountant", Manager = "manager", Auditor = "auditor";

    /// <summary>Роли, которыми управляет только супер-администратор.</summary>
    public static readonly string[] Privileged = [Admin, SuperAdmin, Director, "cfo", "treasurer"];

    static readonly Dictionary<string, string[]> Implied = new()
    {
        [SuperAdmin] = [Admin],
        [ChiefAccountant] = [Accountant],
        [BranchManager] = [Manager],
        [Director] = [Auditor],
        ["cfo"] = [Auditor],
    };

    public static bool IsPrivileged(string role) => Privileged.Contains(role);

    /// <summary>Добавляет базовые роли составных (супер-администратор включает администратора и т. д.).</summary>
    public static string[] Expand(IEnumerable<string> roles)
    {
        var list = roles.Distinct().ToArray();
        var set = new HashSet<string>(list);
        foreach (var role in list)
            if (Implied.TryGetValue(role, out var more)) foreach (var m in more) set.Add(m);
        return set.OrderBy(x => x, StringComparer.Ordinal).ToArray();
    }

    /// <summary>Роли admin/superadmin, состав которых изменился (выдача или снятие).</summary>
    public static string[] PrivilegedChanges(IEnumerable<string> before, IEnumerable<string> after)
    {
        var b = before.Where(IsPrivileged).ToArray();
        var a = after.Where(IsPrivileged).ToArray();
        return b.Except(a).Concat(a.Except(b)).Distinct().OrderBy(x => x, StringComparer.Ordinal).ToArray();
    }

    /// <summary>Создание сотрудника: админские роли назначает только супер-администратор.</summary>
    public static RoleDecision? CanCreate(bool actorSuperAdmin, IEnumerable<string> roles) =>
        !actorSuperAdmin && roles.Any(IsPrivileged)
            ? new(403, "Роли администратора и супер-администратора назначает только супер-администратор.") : null;

    /// <summary>Изменение или отключение: администратор не трогает администраторов и не меняет админские роли.</summary>
    public static RoleDecision? CanModify(bool actorSuperAdmin, IEnumerable<string> targetRoles, IEnumerable<string>? newRoles)
    {
        if (actorSuperAdmin) return null;
        if (targetRoles.Any(IsPrivileged)) return new(403, "Учётную запись администратора или супер-администратора изменяет только супер-администратор.");
        if (newRoles is not null && newRoles.Any(IsPrivileged)) return new(403, "Роли администратора и супер-администратора назначает только супер-администратор.");
        return null;
    }

    /// <summary>Последний активный супер-администратор остаётся активным и сохраняет роль.</summary>
    public static RoleDecision? KeepsLastSuperAdmin(int activeSuperAdmins, bool targetIsActiveSuperAdmin, bool staysActiveSuperAdmin) =>
        targetIsActiveSuperAdmin && !staysActiveSuperAdmin && activeSuperAdmins <= 1
            ? new(409, "Нельзя отключить или лишить роли последнего активного супер-администратора.") : null;

    /// <summary>Изменение админских ролей подтверждается паролем действующего супер-администратора.</summary>
    public static bool NeedsConfirmation(IEnumerable<string> before, IEnumerable<string> after) => PrivilegedChanges(before, after).Length > 0;

    public const string ConfirmationRequired = "Подтвердите изменение административных ролей своим паролем.";
    public const string SuperAdminOnly = "Это действие доступно только супер-администратору.";
}
