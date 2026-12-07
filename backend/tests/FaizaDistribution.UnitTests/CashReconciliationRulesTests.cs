using FaizaDistribution.Application;
using Xunit;

namespace FaizaDistribution.UnitTests;

public sealed class CashReconciliationRulesTests
{
    [Fact]
    public void PeriodClosingIncludesOpeningActivationsAndNetLedgerMovement()
    {
        Assert.Equal(132.35m, CashReconciliationRules.Closing(100.10m, 20m, 18.25m, 6m));
    }

    [Theory]
    [InlineData(125.00, 130.00, 5.00, true)]
    [InlineData(125.00, 130.00, 4.99, false)]
    public void ClosedShiftMatchesWhenItsRecordedDifferenceExplainsPhysicalCash(
        decimal expected, decimal closingBalance, decimal recordedDifference, bool matches)
    {
        Assert.Equal(matches, CashReconciliationRules.ClosedShiftMatches(expected, closingBalance, recordedDifference));
    }

    [Fact]
    public void ClosedShiftWithoutRecordedDifferenceIsNotReconciled()
    {
        Assert.False(CashReconciliationRules.ClosedShiftMatches(100m, 101m, null));
    }
}
