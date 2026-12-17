using FaizaDistribution.Application;
using FaizaDistribution.Infrastructure;
using Microsoft.AspNetCore.DataProtection;
using Xunit;

namespace FaizaDistribution.UnitTests;

public class HrRulesTests
{
    [Fact]
    public void EmployeeAddressRequiresCityStreetAndBuilding()
    {
        Assert.Equal("г. Душанбе, ул. Рудаки, д. 7, кв. 12", HrRules.FormatAddress(" Душанбе ", " Рудаки ", " 7 ", " 12 "));
        Assert.Null(HrRules.FormatAddress(null, "Рудаки", "7", null));
        Assert.Null(HrRules.FormatAddress("Душанбе", "bad, street", "7", null));
    }
    static readonly DateOnly Today = new(2026, 12, 9);
    static EmployeeProfileInput Input(string? phone = null, string? passport = null, string? taxId = null, string? salary = null, DateOnly? birth = null, string? status = null, string? reason = null, DateOnly? hire = null, DateOnly? dismissed = null)
        => new(birth, phone, null, null, null, null, null, null, passport, taxId, salary, "Кассир", null, null, hire, null, status, dismissed, reason, null, null, null);

    [Theory]
    [InlineData("+992 93 123-45-67", "+992931234567")]
    [InlineData("+992(93)1234567", "+992931234567")]
    [InlineData("931234567", null)]
    [InlineData("+7 900 123 45 67", null)]
    [InlineData("", null)]
    public void PhoneIsNormalizedToTajikFormat(string raw, string? expected) => Assert.Equal(expected, HrRules.NormalizePhone(raw));

    [Fact]
    public void NewEmployeeWithTwoDifferentNumbersPasses() => Assert.Null(HrRules.ValidateNewContacts("+992 93 123-45-67", "+992907654321"));

    [Theory]
    [InlineData(null, "+992907654321", HrRules.PrimaryPhoneRequired)]
    [InlineData(" ", "+992907654321", HrRules.PrimaryPhoneRequired)]
    [InlineData("+992931234567", null, HrRules.SecondaryPhoneRequired)]
    [InlineData("+992931234567", "", HrRules.SecondaryPhoneRequired)]
    [InlineData("931234567", "+992907654321", HrRules.PhoneFormat)]
    [InlineData("+992931234567", "+7 900 123 45 67", HrRules.PhoneFormat)]
    [InlineData("+992931234567", "+992 (93) 123-45-67", HrRules.PhonesMustDiffer)]
    public void NewEmployeeContactsAreRejected(string? phone, string? phone2, string expected) => Assert.Equal(expected, HrRules.ValidateNewContacts(phone, phone2));

    [Fact]
    public void ValidCardPasses() => Assert.Null(HrRules.Validate(Input("+992931234567", "A 1234567", "123456789", "2500.50", new DateOnly(1990, 5, 1)), Today));

    [Theory]
    [InlineData("12345678")]
    [InlineData("1234567890")]
    [InlineData("12345678a")]
    public void TaxIdMustBeNineDigits(string taxId) => Assert.NotNull(HrRules.Validate(Input(taxId: taxId), Today));

    [Fact]
    public void BadPhoneAndNulCharactersAreRejected()
    {
        Assert.Equal("Телефон указывается в формате +992XXXXXXXXX.", HrRules.Validate(Input(phone: "12345"), Today));
        Assert.NotNull(HrRules.Validate(Input() with { Address = "ул.\0Рудаки" }, Today));
        Assert.NotNull(HrRules.Validate(Input() with { Position = new string('x', 121) }, Today));
    }

    [Theory]
    [InlineData("-1")]
    [InlineData("10.555")]
    [InlineData("abc")]
    public void SalaryRejectsNegativeAndExcessPrecision(string salary) => Assert.NotNull(HrRules.Validate(Input(salary: salary), Today));

    [Fact]
    public void SalaryIsNormalizedWithTwoDecimals() => Assert.Equal("1500.00", HrRules.NormalizeSalary("1500"));

    [Fact]
    public void DatesAreChecked()
    {
        Assert.NotNull(HrRules.Validate(Input(birth: Today.AddYears(-10)), Today));
        Assert.NotNull(HrRules.Validate(Input(hire: new DateOnly(2020, 1, 1), dismissed: new DateOnly(2019, 1, 1)), Today));
    }

    [Fact]
    public void DismissalRequiresReason()
    {
        Assert.Equal("Укажите причину увольнения.", HrRules.Validate(Input(status: "dismissed"), Today));
        Assert.Null(HrRules.Validate(Input(status: "dismissed", reason: "По собственному желанию"), Today));
    }

    [Fact]
    public void LeaveRules()
    {
        Assert.Null(HrRules.ValidateLeave(new("vacation", new DateOnly(2026, 12, 1), new DateOnly(2026, 12, 14), null), Today));
        Assert.NotNull(HrRules.ValidateLeave(new("holiday", new DateOnly(2026, 12, 1), new DateOnly(2026, 12, 14), null), Today));
        Assert.NotNull(HrRules.ValidateLeave(new("sick", new DateOnly(2026, 12, 14), new DateOnly(2026, 12, 1), null), Today));
    }

    [Fact]
    public void ResumeMustBeSmallPdf()
    {
        var pdf = System.Text.Encoding.ASCII.GetBytes("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n%%EOF");
        Assert.Null(HrRules.ValidateResume(pdf, "cv.pdf"));
        Assert.Equal("Файл не является PDF.", HrRules.ValidateResume(System.Text.Encoding.ASCII.GetBytes("MZ......%%EOF"), "cv.pdf"));
        Assert.NotNull(HrRules.ValidateResume(new byte[HrRules.MaxResumeBytes + 1], "cv.pdf"));
        Assert.NotNull(HrRules.ValidateResume(System.Text.Encoding.ASCII.GetBytes("%PDF-1.4 /JavaScript %%EOF"), "cv.pdf"));
        Assert.NotNull(HrRules.ValidateResume(pdf, "../cv.pdf"));
    }

    [Fact]
    public void SensitiveValuesRoundTripAndAreNotStoredInPlainText()
    {
        var protector = new HrProtector(new EphemeralDataProtectionProvider());
        var cipher = protector.Protect("A 1234567")!;
        Assert.DoesNotContain("1234567", cipher);
        Assert.Equal("A 1234567", protector.Unprotect(cipher));
        Assert.Null(protector.Protect(""));
        Assert.Null(protector.Unprotect(null));
    }

    [Fact]
    public void CiphertextFromAnotherKeyRingIsNotReadable()
    {
        var cipher = new HrProtector(new EphemeralDataProtectionProvider()).Protect("123456789")!;
        Assert.Null(new HrProtector(new EphemeralDataProtectionProvider()).Unprotect(cipher));
    }
}
