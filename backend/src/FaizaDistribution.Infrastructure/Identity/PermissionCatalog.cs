using FaizaDistribution.Application;

namespace FaizaDistribution.Infrastructure;

/// <summary>
/// F-016: серверный перечень эффективных прав сотрудника для интерфейса (GET /api/auth/permissions).
/// Это контракт отображения: каждое действие по-прежнему проверяет свой маршрут ([Authorize], AccessMiddleware,
/// ICashboxAccess, BranchScope). Матрица разделов повторяет серверные правила, чтобы интерфейс не показывал
/// ссылок, которые закончатся ответом 403; интерфейс берёт её отсюда, а не из собственной копии.
/// </summary>
public static class PermissionCatalog
{
    const string A = "admin", B = "accountant", C = "cashier", M = "manager", U = "auditor";
    const string K = "storekeeper", S = "sales_rep", L = "logistician", R = "marketer";
    // V11: superadmin, chief_accountant, branch_manager и director хранятся вместе с базовыми ролями (RoleRules.Expand),
    // поэтому разделы им открываются через admin, accountant, manager и auditor; отдельный раздел только у «Кадры».
    const string H = "hr";
    const string T = "treasurer", P = "procurement_specialist", D = "driver";

    public static readonly IReadOnlyDictionary<string, string[]> Sections = new Dictionary<string, string[]>
    {
        ["overview"] = [A, B, C, M, U, T],
        ["activity"] = [A, B, C, M, U, K, S, L, R, H, T, P, D],
        ["dashboard"] = [A, B, M, U],
        ["operations"] = [A, B, C, M, U],
        ["approvals"] = [B, C, M, U],
        ["shifts"] = [A, B, C, M, U],
        ["transfers"] = [A, B, C, M, U],
        ["debts"] = [A, B, M, U],
        ["reports"] = [A, B, M, U],
        ["branches"] = [A, B, M],
        ["company"] = [A, B, C, M, U],
        ["partners"] = [A, B, C, M, U],
        ["representatives"] = [A, B, C, M, U],
        ["cashboxes"] = [A, B, C, M, U],
        ["counterparties"] = [A, B, C, M, U],
        ["categories"] = [A, B, C, M, U],
        ["audit"] = [A, B, M, U],
        ["users"] = [A],
        ["backups"] = [A],
        ["settings"] = [A],
        ["security"] = [A, B, C, M, U, K, S, L, R, H, T, P, D],
        ["hr"] = [A, H, "director", "branch_manager"],
        ["banks"] = [A, B, M, U, T],
        ["budgets"] = [A, B, M, U, T],
        ["catalog"] = [A, B, M, U, K, S, L, R, P],
        ["profiles"] = [A, B, M, U, S, R, P],
        ["purchases"] = [A, B, M, U, K, P],
        ["sales"] = [A, B, M, U, S, K, L],
        ["logistics"] = [A, B, M, U, L],
        ["marketing"] = [A, B, M, U, R],
        ["equipment"] = [A, B, M, U, R, S],
        ["products"] = [A, B, M, U, K, S, L, R, P],
        ["stock"] = [A, B, M, U, K, S, L, P],
        ["stockdocs"] = [A, B, M, U, K, L],
        ["warehouses"] = [A, B, M, U, K, S, L, P],
        ["insights"] = [A, B, C, M, U],
    };

    /// <summary>V1.0.1: pages of the management modules and the permission from <see cref="PermissionRegistry"/> that opens each.</summary>
    public static readonly IReadOnlyDictionary<string, string> ModuleSections = new Dictionary<string, string>
    {
        ["executive"] = "executive.read",
        ["fincenter"] = "finance.read",
        ["approvalcenter"] = "approvals.read",
        ["strategy"] = "strategy.read",
        ["processes"] = "processes.read",
        ["orgchart"] = "organization.read",
        ["branchcenter"] = "branches.read",
        ["accesscenter"] = "access.read",
        ["requests"] = "procurement.read",
        ["mytrips"] = "delivery.execute",
    };

    public sealed record Effective(string[] Roles, string[] Sections, IReadOnlyDictionary<string, bool> Abilities, bool SeparateAdminDuties);

    /// <summary>
    /// Эффективные права по текущим ролям из базы. <paramref name="separateAdminDuties"/> — Security:SeparateAdminDuties:
    /// администратор без финансовой роли не изменяет финансовые данные (сервер отвечает 403 separation_of_duties).
    /// </summary>
    public static Effective For(IReadOnlyCollection<string> roles, bool separateAdminDuties, IEnumerable<string>? delegated = null)
    {
        bool Has(string role) => roles.Contains(role);
        var admin = Has(A);
        var accountant = admin || Has(B);
        var financeBlocked = separateAdminDuties && admin && !Has(B) && !Has(C) && !Has(M);
        var abilities = new Dictionary<string, bool>
        {
            ["admin"] = admin,
            ["accountant"] = accountant,
            ["financeManage"] = accountant && !financeBlocked,
            ["writeDocuments"] = (accountant || Has(C)) && !financeBlocked,
            ["collect"] = (accountant || Has(M)) && !financeBlocked,
            ["approve"] = Has(B) || Has(M) || Has("director") || Has("cfo"),
            ["executePayments"] = (Has(B) || admin || Has(T)) && !financeBlocked,
            ["audit"] = accountant || Has(M) || Has(U),
            ["readOnly"] = !admin && !Has(B) && !Has(C) && !Has(M) && Has(U),
            ["manageDistribution"] = admin || Has(M),
            ["manageIntegrationClients"] = Has("superadmin"),
            ["manageSecurity"] = Has("superadmin"),
            ["grantAdminRoles"] = Has("superadmin"),
            ["managePeriods"] = admin || Has("chief_accountant"),
            ["manageApprovalLimits"] = admin || Has("chief_accountant"),
            ["viewEmployees"] = admin || Has(H),
        };
        var permissions = PermissionRegistry.Permissions(roles);
        permissions.UnionWith(delegated ?? []);
        string[] sections =
        [
            .. Sections.Where(x => x.Value.Any(roles.Contains)).Select(x => x.Key),
            .. roles.Count > 0 ? ["workspace"] : Array.Empty<string>(),
            .. ModuleSections.Where(x => permissions.Contains(x.Value)).Select(x => x.Key),
        ];
        return new Effective([.. roles.Order(StringComparer.Ordinal)], sections, abilities, separateAdminDuties);
    }
}
