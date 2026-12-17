using FaizaDistribution.Application;
using Xunit;

namespace FaizaDistribution.UnitTests;

public sealed class PermissionRegistryTests
{
    [Fact]
    public void EighteenCanonicalRolesAreNumberedAndUnique()
    {
        Assert.Equal(Enumerable.Range(1, 18), PermissionRegistry.Roles.Select(x => x.Number).Order());
        Assert.Equal(18, PermissionRegistry.Roles.Select(x => x.Code).Distinct().Count());
        Assert.Equal("ceo", PermissionRegistry.Find("director")!.Canonical);
    }

    [Theory]
    [InlineData("admin")]
    [InlineData("superadmin")]
    [InlineData("auditor")]
    [InlineData("ceo")]
    public void NoFinancialWritesFromAdministrationOrOversight(string role)
    {
        string[] stored = role == "ceo" ? RoleRules.Expand(["director"]) : RoleRules.Expand([role]);
        foreach (var permission in new[] { "cash.create", "cash.post", "accounting.create", "accounting.post", "accounting.reverse", "treasury.post", "treasury.execute" })
            Assert.False(PermissionRegistry.Allows(stored, permission), $"{role} must not have {permission}");
    }

    [Fact]
    public void TreasurerExecutesButNeverApproves()
    {
        Assert.True(PermissionRegistry.Allows(["treasurer"], "treasury.execute"));
        Assert.DoesNotContain(PermissionRegistry.Permissions(["treasurer"]), x => x.EndsWith(".approve") || x.EndsWith(".reject"));
    }

    [Fact]
    public void UnknownRoleGetsNothing()
    {
        Assert.Empty(PermissionRegistry.Permissions(["root"]));
        Assert.False(PermissionRegistry.Allows([], "cash.read"));
    }

    [Theory]
    [InlineData("treasurer", "cashier")]
    [InlineData("treasurer", "chief_accountant")]
    [InlineData("treasurer", "cfo")]
    [InlineData("treasurer", "procurement_specialist")]
    [InlineData("procurement_specialist", "storekeeper")]
    public void ConflictingDutiesAreBlocked(string first, string second) =>
        Assert.NotNull(PermissionRegistry.NewBlockingConflict([], RoleRules.Expand([first, second])));

    [Fact]
    public void AnExistingConflictDoesNotBlockUnrelatedChanges() =>
        Assert.Null(PermissionRegistry.NewBlockingConflict(["treasurer", "cashier"], ["treasurer", "cashier", "hr"]));

    [Theory]
    [InlineData("access.assign")]
    [InlineData("cash.post")]
    [InlineData("no.such")]
    public void DangerousPermissionsCannotBeDelegated(string permission) => Assert.False(PermissionRegistry.Delegable(permission));
}
