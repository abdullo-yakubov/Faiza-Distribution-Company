using FaizaDistribution.Domain;
using FaizaDistribution.Infrastructure;
using Xunit;

namespace FaizaDistribution.UnitTests;

/// <summary>F-009 / D-V11-005: ротация refresh-токена при гонке вкладок не ослабляет обнаружение повтора.</summary>
public sealed class RefreshRotationTests
{
    private static readonly DateTime Now = new(2026, 12, 9, 10, 0, 0, DateTimeKind.Utc);
    private static readonly TimeSpan Window = TimeSpan.FromSeconds(20);

    private static RefreshToken Token(DateTime? revokedAt, bool rotated) =>
        new() { RevokedAt = revokedAt, ReplacedBy = rotated ? Guid.NewGuid() : null, ExpiresAt = Now.AddDays(1) };

    [Fact]
    public void ActiveTokenRotates() =>
        Assert.Equal(RefreshVerdict.Rotate, RefreshRotation.Classify(Token(null, false), Now, Window));

    [Fact]
    public void JustRotatedTokenInsideWindowIsSupersededNotReuse() =>
        Assert.Equal(RefreshVerdict.Superseded, RefreshRotation.Classify(Token(Now.AddSeconds(-3), true), Now, Window));

    [Fact]
    public void RotatedTokenAfterWindowIsReuse() =>
        Assert.Equal(RefreshVerdict.Reuse, RefreshRotation.Classify(Token(Now.AddSeconds(-21), true), Now, Window));

    [Fact]
    public void TokenRevokedByLogoutIsAlwaysReuse() =>
        // Без преемника токен отозван выходом или отзывом сеанса: окна гонки нет.
        Assert.Equal(RefreshVerdict.Reuse, RefreshRotation.Classify(Token(Now.AddSeconds(-1), false), Now, Window));

    [Fact]
    public void DefaultConfigurationIsStrict()
    {
        Assert.Equal(TimeSpan.Zero, RefreshRotation.Grace(null));
        Assert.Equal(RefreshVerdict.Reuse, RefreshRotation.Classify(Token(Now, true), Now, RefreshRotation.Grace(null)));
    }

    [Theory]
    [InlineData(-5, 0)]
    [InlineData(15, 15)]
    [InlineData(3600, 60)]
    public void WindowIsClampedToSafeRange(int configured, int expected) =>
        Assert.Equal(TimeSpan.FromSeconds(expected), RefreshRotation.Grace(configured));

    [Fact]
    public void RevocationTimeInTheFutureIsNotTrusted() =>
        // Неверные часы не должны открывать окно: отрицательный возраст — повтор.
        Assert.Equal(RefreshVerdict.Reuse, RefreshRotation.Classify(Token(Now.AddSeconds(30), true), Now, Window));
}
