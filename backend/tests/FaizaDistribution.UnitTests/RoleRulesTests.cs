using FaizaDistribution.Application;
using FaizaDistribution.Infrastructure;
using Xunit;

namespace FaizaDistribution.UnitTests;

public class RoleRulesTests
{
    [Fact]
    public void Expand_adds_base_roles()
    {
        Assert.Equal(["admin", "superadmin"], RoleRules.Expand(["superadmin"]));
        Assert.Equal(["accountant", "chief_accountant"], RoleRules.Expand(["chief_accountant"]));
        Assert.Equal(["branch_manager", "manager"], RoleRules.Expand(["branch_manager"]));
        Assert.Equal(["auditor", "director"], RoleRules.Expand(["director", "director"]));
        Assert.Equal(["hr"], RoleRules.Expand(["hr"]));
    }

    [Fact]
    public void Only_superadmin_creates_admin_roles()
    {
        Assert.Equal(403, RoleRules.CanCreate(false, ["admin"])?.Status);
        Assert.Equal(403, RoleRules.CanCreate(false, ["cashier", "superadmin"])?.Status);
        Assert.Null(RoleRules.CanCreate(false, ["cashier", "hr"]));
        Assert.Null(RoleRules.CanCreate(true, ["admin", "superadmin"]));
    }

    [Fact]
    public void Admin_cannot_modify_admins_or_grant_admin_roles()
    {
        Assert.Equal(403, RoleRules.CanModify(false, ["admin"], null)?.Status);
        Assert.Equal(403, RoleRules.CanModify(false, ["admin", "superadmin"], ["cashier"])?.Status);
        Assert.Equal(403, RoleRules.CanModify(false, ["cashier"], ["cashier", "admin"])?.Status);
        Assert.Null(RoleRules.CanModify(false, ["cashier"], ["accountant"]));
        Assert.Null(RoleRules.CanModify(true, ["admin"], ["cashier"]));
    }

    [Fact]
    public void Last_active_superadmin_is_protected()
    {
        Assert.Equal(409, RoleRules.KeepsLastSuperAdmin(1, true, false)?.Status);
        Assert.Null(RoleRules.KeepsLastSuperAdmin(2, true, false));
        Assert.Null(RoleRules.KeepsLastSuperAdmin(1, true, true));
        Assert.Null(RoleRules.KeepsLastSuperAdmin(1, false, false));
    }

    [Fact]
    public void Privileged_changes_need_confirmation()
    {
        Assert.True(RoleRules.NeedsConfirmation(["cashier"], ["cashier", "admin"]));
        Assert.True(RoleRules.NeedsConfirmation(["admin"], ["cashier"]));
        Assert.False(RoleRules.NeedsConfirmation(["admin"], ["admin", "cashier"]));
        Assert.Equal(["superadmin"], RoleRules.PrivilegedChanges(["admin"], ["admin", "superadmin"]));
    }

    [Fact]
    public void Hr_sees_only_hr_and_profile_sections()
    {
        var hr = PermissionCatalog.For(["hr"], false);
        Assert.Contains("hr", hr.Sections);
        Assert.DoesNotContain("operations", hr.Sections);
        Assert.DoesNotContain("users", hr.Sections);
        Assert.DoesNotContain("hr", PermissionCatalog.For(["cashier"], false).Sections);
    }

    [Fact]
    public void Director_reads_like_auditor_and_approves()
    {
        var director = PermissionCatalog.For(RoleRules.Expand(["director"]), false);
        Assert.Contains("audit", director.Sections);
        Assert.Contains("approvals", director.Sections);
        Assert.True(director.Abilities["approve"]);
        Assert.False(director.Abilities["admin"]);
        Assert.DoesNotContain("users", director.Sections);
    }

    [Fact]
    public void Chief_accountant_manages_periods_and_superadmin_security()
    {
        Assert.True(PermissionCatalog.For(RoleRules.Expand(["chief_accountant"]), false).Abilities["managePeriods"]);
        Assert.False(PermissionCatalog.For(["accountant"], false).Abilities["managePeriods"]);
        Assert.True(PermissionCatalog.For(RoleRules.Expand(["superadmin"]), false).Abilities["manageSecurity"]);
        Assert.False(PermissionCatalog.For(["admin"], false).Abilities["manageSecurity"]);
    }
}
