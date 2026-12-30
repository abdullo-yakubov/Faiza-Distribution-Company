using FaizaDistribution.Application;
using FaizaDistribution.Infrastructure;
using Xunit;

namespace FaizaDistribution.UnitTests;

public class VerificationLinkTests
{
    [Theory]
    [InlineData("https://cash.example.test", "https://cash.example.test/#/verify?q=42")]
    [InlineData("https://cash.example.test/", "https://cash.example.test/#/verify?q=42")]
    [InlineData("https://example.test/cash/", "https://example.test/cash/#/verify?q=42")]
    [InlineData("http://localhost:8085", "http://localhost:8085/#/verify?q=42")]
    public void Link_holds_only_the_identifier(string origin, string expected) =>
        Assert.Equal(expected, VerificationLink.Build(origin, 42));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("cash.example.test")]
    [InlineData("http://cash.example.test")]
    [InlineData("ftp://cash.example.test")]
    [InlineData("https://user:password@cash.example.test")]
    [InlineData("https://cash.example.test/?a=1")]
    public void Unusable_address_gives_no_link(string? origin) => Assert.Null(VerificationLink.Build(origin, 42));

    [Fact]
    public void Voucher_with_code_stays_on_one_page_and_draft_ignores_the_link()
    {
        byte[] Voucher(bool posted, string? url) => new PdfReport().GenerateVoucher("ООО «Фаиза»", "TJS", true, posted, "ПКО-MAIN-2026-000001",
            new DateOnly(2026, 12, 4), "Основная касса", "MAIN", "Оплата покупателя", "ООО «Покупатель»", new string('Д', 1000), 1234567.89m, url);
        var withCode = Voucher(true, VerificationLink.Build("https://cash.example.test", 42));
        Assert.Equal("%PDF", System.Text.Encoding.ASCII.GetString(withCode, 0, 4));
        Assert.Equal(1, Pages(withCode));
        // Векторный QR заметно увеличивает файл; у черновика его быть не должно.
        Assert.True(withCode.Length > Voucher(true, null).Length + 200);
        Assert.InRange(Voucher(false, "https://cash.example.test/#/verify?q=42").Length - Voucher(false, null).Length, -100, 100);
    }

    private static int Pages(byte[] pdf) =>
        System.Text.RegularExpressions.Regex.Matches(System.Text.Encoding.Latin1.GetString(pdf), @"/Type\s*/Page(?![a-zA-Z])").Count;
}
