namespace FaizaDistribution.Application;

public static class CashReconciliationRules
{
    public static decimal Closing(decimal opening, decimal activations, decimal income, decimal expense) =>
        opening + activations + income - expense;

    public static bool ClosedShiftMatches(decimal expected, decimal? closingBalance, decimal? recordedDifference) =>
        closingBalance.HasValue && recordedDifference.HasValue && closingBalance.Value - recordedDifference.Value == expected;
}
