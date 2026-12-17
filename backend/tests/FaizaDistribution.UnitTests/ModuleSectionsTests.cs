using FaizaDistribution.Application;
using FaizaDistribution.Infrastructure;
using Xunit;

namespace FaizaDistribution.UnitTests;

/// <summary>V1.0.1: the menu of the management modules follows the permission registry.</summary>
public sealed class ModuleSectionsTests
{
    [Fact]
    public void EveryModulePageUsesARegisteredPermission()
    {
        var known = PermissionRegistry.Permissions(["superadmin", "admin", "director", "cfo", "chief_accountant", "accountant", "cashier",
            "branch_manager", "manager", "hr", "storekeeper", "sales_rep", "logistician", "marketer", "auditor", "procurement_specialist", "treasurer", "driver"]);
        Assert.All(PermissionCatalog.ModuleSections.Values, permission => Assert.Contains(permission, known));
    }

    [Fact]
    public void DriverSeesOwnTripsAndNoManagementPages()
    {
        var sections = PermissionCatalog.For(["driver"], false).Sections;
        Assert.Contains("workspace", sections);
        Assert.Contains("mytrips", sections);
        foreach (var page in new[] { "executive", "fincenter", "accesscenter", "approvalcenter", "requests" })
            Assert.DoesNotContain(page, sections);
    }

    [Fact]
    public void DelegatedPermissionOpensItsPageOnly()
    {
        var before = PermissionCatalog.For(["cashier"], false).Sections;
        Assert.DoesNotContain("executive", before);
        var after = PermissionCatalog.For(["cashier"], false, ["executive.read"]).Sections;
        Assert.Equal(before.Append("executive").Order(), after.Order());
    }

    [Fact]
    public void NoRolesMeansNoWorkspace() => Assert.Empty(PermissionCatalog.For([], false).Sections);
}
