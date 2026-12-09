using FaizaDistribution.Application;
using Xunit;

public class DocumentNumberingRulesTests
{
    static readonly DateOnly Day = new(2026, 3, 1);
    static NumberedDocument Doc(long id, string number, bool reversal = false, bool reversed = false, long? transfer = null) => new(id, number, Day, reversal, reversed, transfer);

    [Theory]
    [InlineData("ПКО-CASH-DSH-001-2026-000012", 2026, 12L)]
    [InlineData("ПЕРЕВОД-РКО-MAIN-2026-000003", 2026, 3L)]
    [InlineData("ИНК-ПКО-MAIN-2026-1234567", 2026, 1234567L)]
    [InlineData("ПКО-MAIN-2025-000012", 2026, null)]
    [InlineData("ПКО-MAIN-2026-000000", 2026, null)]
    [InlineData("без номера", 2026, null)]
    public void Sequence_number_is_parsed_from_the_tail(string number, int year, long? expected) =>
        Assert.Equal(expected, DocumentNumberingRules.SequenceNumber(number, year));

    [Fact]
    public void Continuous_sequence_with_reversals_and_transfers_is_consistent()
    {
        var report = DocumentNumberingRules.Reconcile("income", 2026, 4,
        [
            Doc(1, "ПКО-M-2026-000001", reversed: true),
            Doc(2, "ПКО-M-2026-000002", reversal: true),
            Doc(3, "ПЕРЕВОД-ПКО-M-2026-000003", transfer: 7),
            Doc(4, "ПКО-M-2026-000004")
        ]);
        Assert.True(report.Consistent);
        Assert.Equal(4, report.Issued);
        Assert.Empty(report.Anomalies);
        Assert.Equal(1, report.States[DocumentNumberingRules.Reversed]);
        Assert.Equal(1, report.States[DocumentNumberingRules.Reversal]);
        Assert.Equal(1, report.States[DocumentNumberingRules.Transfer]);
        Assert.Equal(1, report.States[DocumentNumberingRules.Posted]);
    }

    [Fact]
    public void Gaps_duplicates_and_numbers_beyond_counter_are_explained()
    {
        var report = DocumentNumberingRules.Reconcile("expense", 2026, 4,
        [
            Doc(1, "РКО-M-2026-000001"),
            Doc(2, "РКО-M-2026-000002"),
            Doc(3, "ИНК-РКО-M-2026-000002"),
            Doc(5, "РКО-M-2026-000005"),
            Doc(6, "РКО-M-2025-000006")
        ]);
        Assert.False(report.Consistent);
        Assert.Equal(2, report.Gaps); // 3 и 4
        Assert.Equal(1, report.Duplicates);
        Assert.Equal(1, report.BeyondCounter);
        Assert.Equal(1, report.Unparsed);
        Assert.Contains(report.Anomalies, a => a.Number == 3 && a.State == DocumentNumberingRules.Missing && a.Explanation.Length > 0);
        Assert.Contains(report.Anomalies, a => a.Number == 2 && a.State == DocumentNumberingRules.Duplicate && a.DocumentIds.SequenceEqual(new long[] { 2, 3 }));
        Assert.Contains(report.Anomalies, a => a.Number == 5 && a.State == DocumentNumberingRules.BeyondCounter);
    }

    [Fact]
    public void Counter_without_documents_reports_every_number_as_missing()
    {
        var report = DocumentNumberingRules.Reconcile("income", 2026, 3, []);
        Assert.Equal(3, report.Gaps);
        Assert.Equal(0, report.Issued);
        Assert.False(report.Consistent);
    }

    [Fact]
    public void Empty_sequence_is_consistent() => Assert.True(DocumentNumberingRules.Reconcile("income", 2026, 0, []).Consistent);

    [Fact]
    public void Corrupted_counter_is_counted_without_listing_every_gap()
    {
        var report = DocumentNumberingRules.Reconcile("income", 2026, 1_000_000_000, [Doc(1, "ПКО-M-2026-000001")]);
        Assert.Equal(999_999_999, report.Gaps);
        Assert.Equal(DocumentNumberingRules.MaxListedGaps, report.Anomalies.Count(a => a.State == DocumentNumberingRules.Missing));
    }
}
