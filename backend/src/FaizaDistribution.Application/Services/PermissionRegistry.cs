namespace FaizaDistribution.Application;

/// <summary>Role of the company model. <paramref name="Code"/> is the identifier stored in the database.</summary>
public sealed record CanonicalRole(int Number, string Code, string Canonical, string Name, string Responsibility, string Scope, string[] Permissions);

/// <summary>Separation-of-duties conflict between two roles. A blocking conflict cannot be newly assigned.</summary>
public sealed record RoleConflict(string First, string Second, bool Blocking, string Reason);

public sealed record PermissionItem(string Code, string Name);

/// <summary>
/// V1.0.1: the single authoritative registry of roles, modules, actions and grants. Default deny: a permission
/// exists only when listed here. Endpoints added in V1.0.1 are protected by it directly; endpoints that existed
/// before keep their role attributes (compatibility), and RegistryTests keep both models consistent.
/// Resource scope (branch, cashbox, ownership), document state and approval limits are checked on top of it.
/// </summary>
public static class PermissionRegistry
{
    public const string Company = "company", Branch = "branch", Assigned = "assigned", Own = "own";

    public static readonly PermissionItem[] Actions =
    [
        new("read", "Просмотр"), new("create", "Создание"), new("update_draft", "Изменение черновика"),
        new("delete_draft", "Удаление черновика"), new("approve", "Согласование"), new("reject", "Отклонение"),
        new("post", "Проведение"), new("execute", "Исполнение"), new("reverse", "Сторнирование"),
        new("export", "Экспорт"), new("assign", "Назначение"), new("configure", "Настройка"),
        new("audit", "Проверка журнала"), new("receive", "Приёмка"), new("delegate", "Делегирование"),
    ];

    public static readonly PermissionItem[] Modules =
    [
        new("executive", "Центр руководителя"), new("finance", "Финансы"), new("treasury", "Казначейство"),
        new("accounting", "Бухгалтерия"), new("cash", "Касса"), new("approvals", "Согласования"),
        new("organization", "Организационная структура"), new("access", "Пользователи и доступ"),
        new("strategy", "Цели и показатели"), new("branches", "Филиалы"), new("procurement", "Снабжение"),
        new("delivery", "Доставка"), new("processes", "Бизнес-процессы"), new("sales", "Продажи"),
        new("warehouse", "Склад"), new("logistics", "Логистика"), new("marketing", "Маркетинг"),
        new("hr", "Кадры"), new("audit", "Аудит"), new("system", "Система"),
    ];

    public static readonly IReadOnlyList<CanonicalRole> Roles =
    [
        Role(1, "superadmin", "superadmin", "Супер-администратор", "Технические настройки, управление доступом, политики безопасности и восстановление.", Company,
            "system:read,configure,execute,audit", "access:read,assign,configure,audit,export"),
        Role(2, "admin", "admin", "Администратор", "Учётные записи, назначение разрешённых ролей, справочники и настройки.", Company,
            "system:read,configure", "access:read,assign,audit,export", "organization:read,create,update_draft,delete_draft,assign,configure",
            "executive:read", "finance:read", "treasury:read", "accounting:read", "cash:read", "branches:read", "processes:read",
            "hr:read", "audit:read", "sales:read", "warehouse:read", "logistics:read", "procurement:read", "marketing:read", "strategy:read", "delivery:read"),
        Role(3, "director", "ceo", "Директор", "Показатели компании, стратегия, контроль структуры и согласования верхнего уровня.", Company,
            "executive:read,export", "finance:read,export", "treasury:read", "accounting:read", "cash:read", "approvals:read,approve,reject,delegate",
            "strategy:read,create,update_draft,approve,assign", "organization:read", "access:read", "branches:read,export", "processes:read",
            "procurement:read,approve,reject", "sales:read", "warehouse:read", "logistics:read", "delivery:read", "marketing:read", "hr:read", "audit:read"),
        Role(4, "cfo", "cfo", "Финансовый директор", "Планирование, движение денег, контроль казначейства, бюджеты, риски и лимиты согласования.", Company,
            "executive:read,export", "finance:read,create,update_draft,approve,reject,export,configure", "treasury:read,approve,reject,configure,export",
            "accounting:read", "cash:read", "approvals:read,approve,reject,configure,delegate", "strategy:read,create,update_draft",
            "organization:read", "branches:read", "processes:read", "procurement:read,approve,reject,configure", "sales:read", "audit:read"),
        Role(5, "chief_accountant", "chief_accountant", "Главный бухгалтер", "Контроль учёта, отчётность, сверки, закрытие периодов и разрешённые исправления.", Company,
            "finance:read,export", "accounting:read,create,update_draft,approve,reverse,post,export,configure", "cash:read,reverse", "treasury:read",
            "approvals:read,approve,reject,configure,delegate", "organization:read", "branches:read", "processes:read", "audit:read"),
        Role(6, "accountant", "accountant", "Бухгалтер", "Назначенные учётные документы, сверка, дебиторская и кредиторская задолженность.", Assigned,
            "finance:read,create,update_draft,delete_draft", "accounting:read,create,update_draft,post,export", "cash:read,create,post", "treasury:read,create",
            "approvals:read,approve,reject", "procurement:read", "sales:read", "warehouse:read", "logistics:read", "strategy:read",
            "processes:read", "branches:read", "organization:read"),
        Role(7, "cashier", "cashier", "Кассир", "Назначенные кассы, смены, приход и расход, сверка остатка.", Assigned,
            "cash:read,create,update_draft,post", "approvals:read", "processes:read", "organization:read"),
        Role(8, "branch_manager", "branch_manager", "Руководитель филиала", "Работа филиала, сотрудники, планы продаж, показатели и согласования в своём филиале.", Branch,
            "branches:read,update_draft,export", "strategy:read,create,update_draft,assign", "hr:read", "sales:read,approve", "organization:read",
            "approvals:read,approve,reject,delegate", "processes:read", "procurement:read,create,approve,reject"),
        Role(9, "manager", "manager", "Руководитель", "Назначенные процессы, клиенты, задачи, заказы и делегированные согласования.", Branch,
            "sales:read,create,update_draft,approve", "approvals:read,approve,reject,delegate", "processes:read", "branches:read", "strategy:read",
            "organization:read", "procurement:read,create,update_draft,approve,reject", "finance:read", "cash:read", "warehouse:read", "logistics:read",
            "marketing:read", "delivery:read"),
        Role(10, "hr", "hr", "Кадры", "Личные карточки, назначения в структуре и кадровая аналитика.", Company,
            "hr:read,create,update_draft,export", "organization:read,create,update_draft,assign"),
        Role(11, "storekeeper", "storekeeper", "Кладовщик", "Остатки назначенного склада, приёмка, отбор, отгрузка и инвентаризация.", Assigned,
            "warehouse:read,create,update_draft,post,execute", "procurement:read,create,receive", "sales:read", "strategy:read", "organization:read", "processes:read"),
        Role(12, "sales_rep", "sales_rep", "Торговый представитель", "Закреплённые клиенты, заказы, визиты, планы и сбор оплаты.", Own,
            "sales:read,create,update_draft", "strategy:read", "organization:read"),
        Role(13, "logistician", "logistician", "Логист", "Маршруты, планирование доставки, назначение транспорта и контроль рейсов.", Branch,
            "logistics:read,create,update_draft,execute,assign", "delivery:read", "warehouse:read", "processes:read", "organization:read", "strategy:read"),
        Role(14, "marketer", "marketer", "Маркетолог", "Кампании, акции, бюджеты и аналитика.", Branch,
            "marketing:read,create,update_draft,configure,export", "strategy:read", "organization:read"),
        Role(15, "auditor", "auditor", "Аудитор", "Только чтение разрешённых данных, доказательства аудита и отчёты.", Company,
            "executive:read", "finance:read,export", "treasury:read", "accounting:read,export", "cash:read", "approvals:read", "procurement:read",
            "sales:read", "warehouse:read", "logistics:read", "delivery:read", "processes:read", "branches:read", "organization:read",
            "strategy:read", "access:read", "marketing:read", "audit:read,export,audit"),
        Role(16, "procurement_specialist", "procurement_specialist", "Специалист по снабжению", "Поставщики, заявки на закупку, заказы поставщикам и контроль поставок.", Branch,
            "procurement:read,create,update_draft,delete_draft,execute,export", "warehouse:read", "strategy:read", "organization:read", "processes:read"),
        Role(17, "treasurer", "treasurer", "Казначей", "Банковские счета, движение денег и проведение уже согласованных платежей.", Company,
            "treasury:read,post,execute,export", "finance:read", "approvals:read", "processes:read", "organization:read"),
        Role(18, "driver", "driver", "Водитель", "Назначенные рейсы, адреса доставки, статусы и подтверждение доставки.", Own,
            "delivery:read,execute"),
    ];

    /// <summary>Pairs that must not be combined. Blocking pairs involve only roles introduced in V1.0.1.</summary>
    static readonly RoleConflict[] Pairs =
    [
        new("treasurer", "cashier", true, "Один сотрудник не может и вести кассу, и проводить казначейские платежи."),
        new("treasurer", "accountant", true, "Тот, кто готовит платёж, не должен его проводить."),
        new("treasurer", "cfo", true, "Тот, кто согласует платежи, не должен их проводить."),
        new("treasurer", "procurement_specialist", true, "Тот, кто выбирает поставщика, не должен платить ему."),
        new("procurement_specialist", "storekeeper", true, "Тот, кто заказывает товар, не должен принимать его на склад."),
        new("procurement_specialist", "manager", false, "Заявитель закупки и согласующий совмещены в одном лице."),
        new("cashier", "accountant", false, "Кассовые операции и их учёт выполняет один сотрудник."),
        new("admin", "accountant", false, "Администрирование доступа совмещено с финансовыми операциями."),
        new("admin", "cashier", false, "Администрирование доступа совмещено с кассовыми операциями."),
        new("driver", "storekeeper", false, "Отгрузка со склада и доставка выполняются одним сотрудником."),
    ];

    /// <summary>Roles that change business data and therefore contradict an independent auditor.</summary>
    static readonly string[] Transactional = ["accountant", "cashier", "manager", "chief_accountant", "storekeeper", "procurement_specialist", "treasurer"];

    static readonly Dictionary<string, CanonicalRole> ByCode = Roles.ToDictionary(x => x.Code);

    public static CanonicalRole? Find(string code) => ByCode.GetValueOrDefault(code);

    public static HashSet<string> Permissions(IEnumerable<string> roles) =>
        roles.SelectMany(r => ByCode.TryGetValue(r, out var role) ? role.Permissions : []).ToHashSet(StringComparer.Ordinal);

    public static bool Allows(IEnumerable<string> roles, string permission) => Permissions(roles).Contains(permission);

    public static bool Exists(string permission) => Roles.Any(r => r.Permissions.Contains(permission));

    /// <summary>
    /// Only viewing and approval rights can be lent for a limited time. Administration of access, the system,
    /// the audit trail and every action that moves money or goods stays with the role owner.
    /// </summary>
    public static bool Delegable(string permission)
    {
        var parts = permission.Split('.');
        return parts.Length == 2 && parts[1] is "read" or "approve" or "reject" && parts[0] is not ("access" or "system" or "audit");
    }

    public static RoleConflict[] Conflicts(IReadOnlyCollection<string> roles)
    {
        var found = Pairs.Where(p => roles.Contains(p.First) && roles.Contains(p.Second)).ToList();
        // «auditor» implied by the director or the CFO is their read access, not an independent audit appointment.
        if (roles.Contains("auditor") && !roles.Contains("director") && !roles.Contains("cfo"))
            found.AddRange(Transactional.Where(roles.Contains)
                .Select(r => new RoleConflict("auditor", r, false, "Аудитор не должен проверять собственные операции.")));
        return [.. found];
    }

    /// <summary>Blocking conflict that the change introduces. Existing combinations are reported, not broken.</summary>
    public static RoleConflict? NewBlockingConflict(IReadOnlyCollection<string> before, IReadOnlyCollection<string> after)
    {
        var existing = Conflicts(before).Where(c => c.Blocking).ToHashSet();
        return Conflicts(after).FirstOrDefault(c => c.Blocking && !existing.Contains(c));
    }

    static CanonicalRole Role(int number, string code, string canonical, string name, string responsibility, string scope, params string[] grants) =>
        new(number, code, canonical, name, responsibility, scope,
            [.. grants.SelectMany(g => { var parts = g.Split(':'); return parts[1].Split(',').Select(a => $"{parts[0]}.{a}"); })]);
}
