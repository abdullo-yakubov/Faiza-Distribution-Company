using FaizaDistribution.Infrastructure;
using Xunit;

namespace FaizaDistribution.UnitTests;

/// <summary>F-016: серверный перечень прав — разделы и действия для всех девяти ролей.</summary>
public sealed class PermissionCatalogTests
{
    private static readonly string[] AllRoles = ["admin", "accountant", "cashier", "manager", "auditor", "storekeeper", "sales_rep", "logistician", "marketer", "hr", "treasurer", "procurement_specialist", "driver"];

    [Fact]
    public void EverySectionNamesOnlyKnownRolesAndEveryRoleSeesSecurity()
    {
        Assert.All(PermissionCatalog.Sections.Values.SelectMany(x => x), role => Assert.Contains(role, AllRoles.Append("director").Append("branch_manager")));
        Assert.All(AllRoles, role => Assert.Contains("security", PermissionCatalog.For([role], false).Sections));
    }

    [Fact]
    public void NoRolesMeansNoSectionsAndNoAbilities()
    {
        var none = PermissionCatalog.For([], false);
        Assert.Empty(none.Sections);
        Assert.DoesNotContain(none.Abilities, x => x.Value);
    }

    [Theory]
    [InlineData("storekeeper")]
    [InlineData("sales_rep")]
    [InlineData("logistician")]
    [InlineData("marketer")]
    public void ErpRolesSeeNoCashOrFinanceSections(string role)
    {
        var sections = PermissionCatalog.For([role], false).Sections;
        foreach (var page in new[] { "operations", "shifts", "transfers", "debts", "reports", "audit", "users", "backups", "settings", "banks", "budgets" })
            Assert.DoesNotContain(page, sections);
        Assert.DoesNotContain(PermissionCatalog.For([role], false).Abilities, x => x.Value);
    }

    [Fact]
    public void OnlyAdminManagesUsersBackupsSettingsAndIntegrationClients()
    {
        foreach (var role in AllRoles.Where(r => r != "admin"))
        {
            var effective = PermissionCatalog.For([role], false);
            Assert.DoesNotContain("users", effective.Sections);
            Assert.DoesNotContain("backups", effective.Sections);
            Assert.False(effective.Abilities["manageIntegrationClients"]);
        }
        Assert.False(PermissionCatalog.For(["admin"], false).Abilities["manageIntegrationClients"]);
        Assert.True(PermissionCatalog.For(["admin", "superadmin"], false).Abilities["manageIntegrationClients"]);
    }

    [Fact]
    public void SeparatedAdminCannotChangeFinanceUnlessAlsoFinancialRole()
    {
        var separated = PermissionCatalog.For(["admin"], true).Abilities;
        Assert.False(separated["financeManage"]);
        Assert.False(separated["writeDocuments"]);
        Assert.True(PermissionCatalog.For(["admin"], false).Abilities["financeManage"]);
        Assert.True(PermissionCatalog.For(["admin", "accountant"], true).Abilities["financeManage"]);
    }

    [Fact]
    public void AuditorIsReadOnlyAndCannotApproveOrWrite()
    {
        var auditor = PermissionCatalog.For(["auditor"], false).Abilities;
        Assert.True(auditor["readOnly"]);
        Assert.True(auditor["audit"]);
        Assert.False(auditor["writeDocuments"]);
        Assert.False(auditor["approve"]);
    }

    [Fact]
    public void MultipleRolesUnionSections()
    {
        var both = PermissionCatalog.For(["cashier", "storekeeper"], false).Sections;
        Assert.Contains("operations", both);
        Assert.Contains("stockdocs", both);
        Assert.DoesNotContain("users", both);
    }
}
