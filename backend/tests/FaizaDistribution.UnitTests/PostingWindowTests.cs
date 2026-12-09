using FaizaDistribution.Application;
using FaizaDistribution.Infrastructure;
using Xunit;

namespace FaizaDistribution.UnitTests;

/// <summary>
/// F-025: проведение использует агрегаты окна вместо полного журнала. Тесты доказывают, что решение
/// (номер PostingSeq, остаток на дату, запрет отрицательного остатка) совпадает с прежним расчётом по списку.
/// </summary>
public class PostingWindowTests
{
    private static readonly DateOnly Day = new(2026, 11, 12);

    [Fact]
    public void EmptyLedgerProducesZeroWindow()
    {
        var window = BalanceRules.Window([], Day);
        Assert.Equal(new PostingWindow(0, 0m, null, null), window);
        Assert.True(BalanceRules.CanPost(100m, window, new(Day, 1, "expense", 100m)));
        Assert.False(BalanceRules.CanPost(100m, window, new(Day, 1, "expense", 100.01m)));
    }

    [Fact]
    public void LaterExpenseBlocksBackdatedExpense()
    {
        PostingItem[] ledger = [new(Day.AddDays(1), 1, "expense", 80m)];
        var window = BalanceRules.Window(ledger, Day);
        Assert.Equal(-80m, window.MinRunningAfterDate);
        Assert.False(BalanceRules.CanPost(100m, window, new(Day, 2, "expense", 30m)));
        Assert.True(BalanceRules.CanPost(100m, window, new(Day, 2, "expense", 20m)));
    }

    [Fact]
    public void RandomLedgersMatchFullListRules()
    {
        var random = new Random(20261209);
        for (var iteration = 0; iteration < 5000; iteration++)
        {
            var count = random.Next(0, 40);
            var seqs = Enumerable.Range(1, count).OrderBy(_ => random.Next()).ToArray();
            var ledger = new List<PostingItem>(count);
            for (var i = 0; i < count; i++)
            {
                long? seq = random.Next(50) == 0 ? null : seqs[i];
                ledger.Add(new(Day.AddDays(random.Next(-10, 6)), seq, random.Next(2) == 0 ? "income" : "expense", random.Next(1, 20000) / 100m));
            }
            var opening = random.Next(0, 3) == 0 ? 0m : random.Next(0, 50000) / 100m;
            var date = Day.AddDays(random.Next(-12, 8));
            var window = BalanceRules.Window(ledger, date);

            var expectedSeq = (ledger.Max(x => x.PostingSeq) ?? 0) + 1;
            Assert.Equal(expectedSeq, window.MaxSeq + 1);
            Assert.Equal(BalanceRules.BalanceAt(opening, ledger, date), opening + window.DeltaThroughDate);

            foreach (var type in new[] { "income", "expense" })
            {
                var candidate = new PostingItem(date, expectedSeq, type, random.Next(1, 30000) / 100m);
                Assert.Equal(BalanceRules.CanPost(opening, ledger, candidate), BalanceRules.CanPost(opening, window, candidate));
            }
        }
    }

    [Fact]
    public void SqlReadsOnlyPostedRowsOfOneCashboxInLedgerOrder()
    {
        var sql = BalanceService.PostingWindowSql;
        Assert.Contains("\"CashboxId\" = @cashboxId AND \"Status\" = 'posted'", sql);
        Assert.Contains("ORDER BY o.\"Date\", o.\"PostingSeq\" NULLS FIRST, o.\"Id\"", sql);
        Assert.Contains("ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW", sql);
    }
}
