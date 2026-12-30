using FaizaDistribution.Application;
using Xunit;

namespace FaizaDistribution.UnitTests;

/// <summary>Превышение лимита и отрицательный остаток — разные отказы с разными сообщениями кассиру.</summary>
public class PostingViolationTests
{
    [Theory]
    [InlineData(100, 500, 400, "income", PostingViolation.None)]
    [InlineData(100, 500, 400.01, "income", PostingViolation.LimitExceeded)]
    [InlineData(100, 500, 100, "expense", PostingViolation.None)]
    [InlineData(100, 500, 100.01, "expense", PostingViolation.NegativeBalance)]
    [InlineData(600, 500, 50, "expense", PostingViolation.LimitExceeded)]
    [InlineData(100, 500, 0, "income", PostingViolation.Invalid)]
    [InlineData(100, 500, 1, "transfer", PostingViolation.Invalid)]
    public void Violation_is_classified(double balance, double limit, double amount, string type, PostingViolation expected)
    {
        Assert.Equal(expected, ShiftRules.Check((decimal)balance, (decimal)limit, (decimal)amount, type));
        Assert.Equal(expected == PostingViolation.None, ShiftRules.CanPost((decimal)balance, (decimal)limit, (decimal)amount, type));
    }

    [Fact]
    public void Missing_limit_allows_any_income() =>
        Assert.Equal(PostingViolation.None, ShiftRules.Check(100m, null, 1_000_000m, "income"));
}
