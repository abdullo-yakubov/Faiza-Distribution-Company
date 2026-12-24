using FaizaDistribution.Application;
using Xunit;

namespace FaizaDistribution.UnitTests;

/// <summary>
/// Тесты для защиты диплома: согласование расходов (ApprovalPolicyRules).
/// Пример из жизни: крупный расход кассира должен подтвердить руководитель, а очень крупный — два человека.
/// </summary>
public class ApprovalPolicyRulesTests
{
    static ApprovalLimitRule Rule(string kind, string scope, decimal threshold, int levels,
        string? role = null, long? branchId = null, long? categoryId = null) =>
        new(kind, scope, role, UserId: null, branchId, categoryId, threshold, levels);

    // Тест 3. Если подходят несколько правил, действует самое строгое (больше всего уровней согласования).
    [Fact]
    public void Expense_uses_the_strictest_matching_rule()
    {
        // Arrange: три правила согласования расходов
        var rules = new[]
        {
            Rule("requirement", "role", threshold: 1000m, levels: 1, role: "cashier"),      // расход кассира от 1000 — 1 согласующий
            Rule("requirement", "branch", threshold: 5000m, levels: 2, branchId: 5),        // расход филиала №5 от 5000 — 2 согласующих
            Rule("requirement", "category", threshold: 100m, levels: 3, categoryId: 99),    // другая статья расходов — к нам не относится
        };
        IReadOnlyCollection<string> cashier = ["cashier"];
        var author = Guid.NewGuid();

        // Act: кассир филиала №5 проводит расходы по статье №10 на разные суммы
        int Levels(decimal amount) => ApprovalPolicyRules.RequiredLevels(rules, organizationThreshold: null, "expense", amount,
            isReversal: false, transferId: null, cashier, author, branchId: 5, categoryId: 10);

        // Assert
        Assert.Equal(0, Levels(500m));   // меньше всех порогов — согласование не нужно
        Assert.Equal(1, Levels(2000m));  // сработало только правило кассира
        Assert.Equal(2, Levels(6000m));  // сработали правила кассира и филиала, берём строгое — 2 уровня
    }

    // Тест 4. Согласующий не может подтвердить сумму больше своего лимита.
    [Fact]
    public void Approver_cannot_approve_amount_above_own_limit()
    {
        // Arrange: у роли «менеджер» лимит согласования 10 000
        var rules = new[] { Rule("authority", "role", threshold: 10_000m, levels: 0, role: "manager") };
        IReadOnlyCollection<string> manager = ["manager"];
        IReadOnlyCollection<string> accountant = ["accountant"];

        // Act + Assert
        Assert.True(ApprovalPolicyRules.CanApproveAmount(rules, manager, Guid.NewGuid(), 10_000m));      // ровно лимит — можно
        Assert.False(ApprovalPolicyRules.CanApproveAmount(rules, manager, Guid.NewGuid(), 10_000.01m));  // на 1 дирам больше — нельзя
        Assert.True(ApprovalPolicyRules.CanApproveAmount(rules, accountant, Guid.NewGuid(), 50_000m));   // для бухгалтера лимит не задан — действует старое правило
    }
}
