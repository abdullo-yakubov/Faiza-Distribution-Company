using FaizaDistribution.Application;
using Xunit;

namespace FaizaDistribution.UnitTests;

public class OrganizationRulesTests
{
    [Fact]
    public void Cycle_is_detected_through_the_whole_chain()
    {
        var parents = new Dictionary<long, long?> { [1] = null, [2] = 1, [3] = 2 };
        Assert.True(OrganizationRules.CreatesCycle<long>(1, 3, parents));
        Assert.True(OrganizationRules.CreatesCycle<long>(2, 2, parents));
        Assert.False(OrganizationRules.CreatesCycle<long>(3, 1, parents));
        Assert.False(OrganizationRules.CreatesCycle<long>(1, null, parents));
    }

    [Fact]
    public void Existing_loop_does_not_hang()
    {
        var parents = new Dictionary<long, long?> { [1] = 2, [2] = 1 };
        Assert.True(OrganizationRules.CreatesCycle<long>(3, 1, parents));
    }

    static string? Check(string permission, string role = "branch_manager", int days = 7, bool self = false)
    {
        var (from, now) = (Guid.NewGuid(), DateTime.UtcNow);
        return OrganizationRules.ValidateDelegation(from, self ? from : Guid.NewGuid(), permission, [role], now, now.AddDays(days), "Отпуск", now);
    }

    [Fact]
    public void Delegation_is_limited_to_own_delegable_rights_and_time()
    {
        Assert.Null(Check("procurement.approve"));
        Assert.NotNull(Check("procurement.approve", self: true));
        Assert.NotNull(Check("procurement.approve", role: "cashier"));
        Assert.NotNull(Check("access.assign", role: "admin"));
        Assert.NotNull(Check("procurement.approve", days: 91));
        Assert.NotNull(Check("procurement.approve", days: -1));
    }

    static ApprovalLimitRule Role(string role, decimal limit) => new("authority", "role", role, null, null, null, limit, 0);

    [Fact]
    public void Purchase_approval_fails_closed_without_a_limit()
    {
        var who = new ApprovalPrincipal(Guid.NewGuid(), ["manager"]);
        Assert.False(PurchaseApprovalRules.Covers([], who, 1m));
        Assert.False(PurchaseApprovalRules.Covers([Role("director", 100m)], who, 1m));
        Assert.True(PurchaseApprovalRules.Covers([Role("manager", 100m)], who, 100m));
        Assert.False(PurchaseApprovalRules.Covers([Role("manager", 100m)], who, 100.01m));
    }

    [Fact]
    public void Personal_limit_replaces_role_limits()
    {
        var id = Guid.NewGuid();
        ApprovalLimitRule[] rules = [Role("manager", 1000m), new("authority", "user", null, id, null, null, 10m, 0)];
        Assert.False(PurchaseApprovalRules.Covers(rules, new(id, ["manager"]), 11m));
    }
}
