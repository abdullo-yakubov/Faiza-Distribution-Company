using FaizaDistribution.Application;
using Xunit;

namespace FaizaDistribution.UnitTests;

public class NotificationRulesTests
{
    [Theory]
    [InlineData("approval_pending", "urgent")]
    [InlineData("security_failed_logins", "urgent")]
    [InlineData("security_new_device", "urgent")]
    [InlineData("shift_difference_pending", "warning")]
    [InlineData("overdue_settlement", "warning")]
    [InlineData("backup_problem", "warning")]
    [InlineData("low_stock", "info")]
    public void SeverityMapping(string kind, string expected) => Assert.Equal(expected, NotificationRules.Severity(kind));

    [Fact]
    public void OnlyUrgentMakesSound()
    {
        Assert.True(NotificationRules.IsUrgent("urgent"));
        Assert.False(NotificationRules.IsUrgent("warning"));
    }

    [Fact]
    public void IdIsStable() => Assert.Equal("approval_pending:7", NotificationRules.Id("approval_pending", 7));

    [Theory]
    [InlineData("2026-06-10T12:59:00Z", false)] // 17:59 в Душанбе (UTC+5)
    [InlineData("2026-06-10T13:00:00Z", true)]  // 18:00
    [InlineData("2026-06-10T20:00:00Z", true)]
    public void ShiftOfTodayIsLateAfterSixPm(string utc, bool expected) =>
        Assert.Equal(expected, NotificationRules.ShiftOpenTooLong(new DateOnly(2026, 6, 10), DateTime.Parse(utc, null, System.Globalization.DateTimeStyles.AdjustToUniversal)));

    [Fact]
    public void ShiftOfPreviousDayIsAlwaysLate() =>
        Assert.True(NotificationRules.ShiftOpenTooLong(new DateOnly(2026, 6, 9), new DateTime(2026, 6, 10, 3, 0, 0, DateTimeKind.Utc)));

    [Fact]
    public void ExpiryWindowIsFourteenDays()
    {
        var today = new DateOnly(2026, 6, 10);
        Assert.True(NotificationRules.ExpiresSoon(today.AddDays(14), today));
        Assert.True(NotificationRules.ExpiresSoon(today.AddDays(-3), today));
        Assert.False(NotificationRules.ExpiresSoon(today.AddDays(15), today));
        Assert.False(NotificationRules.ExpiresSoon(null, today));
    }

    [Fact]
    public void LowStockNeedsMinimum()
    {
        Assert.True(NotificationRules.BelowMinimum(4, 5));
        Assert.False(NotificationRules.BelowMinimum(5, 5));
        Assert.False(NotificationRules.BelowMinimum(0, 0));
    }

    [Fact]
    public void BackupIssues()
    {
        var now = new DateTime(2026, 6, 10, 12, 0, 0, DateTimeKind.Utc);
        Assert.Equal("failed", NotificationRules.BackupIssue("failed", now, now));
        Assert.Equal("stale", NotificationRules.BackupIssue("success", now.AddHours(-25), now));
        Assert.Equal("stale", NotificationRules.BackupIssue("never", null, now));
        Assert.Null(NotificationRules.BackupIssue("success", now.AddHours(-23), now));
    }

    [Theory]
    [InlineData(22 * 60, 7 * 60, 23 * 60, true)]
    [InlineData(22 * 60, 7 * 60, 3 * 60, true)]
    [InlineData(22 * 60, 7 * 60, 7 * 60, false)]
    [InlineData(22 * 60, 7 * 60, 12 * 60, false)]
    [InlineData(13 * 60, 14 * 60, 13 * 60 + 30, true)]
    [InlineData(13 * 60, 14 * 60, 14 * 60, false)]
    [InlineData(600, 600, 600, false)]
    public void QuietHours(int from, int to, int now, bool expected) => Assert.Equal(expected, NotificationRules.InQuietHours(from, to, now));
}
