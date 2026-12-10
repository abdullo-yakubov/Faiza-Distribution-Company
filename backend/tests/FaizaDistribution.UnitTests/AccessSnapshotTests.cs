using FaizaDistribution.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FaizaDistribution.UnitTests;

/// <summary>
/// F-026: AccessMiddleware читает пользователя, роли, сеанс, интервал блокировки и доступ к кассе одним SQL.
/// Проверяется трансляция EF Core (без подключения к БД).
/// </summary>
public class AccessSnapshotTests
{
    private static CashDb Db() => new(new DbContextOptionsBuilder<CashDb>().UseNpgsql("Host=localhost;Database=faiza_unit").Options);

    [Fact]
    public void SnapshotTranslatesToSingleStatement()
    {
        using var db = Db();
        var sql = AccessSnapshot.Query(db, Guid.NewGuid(), Guid.NewGuid(), 5, 7).ToQueryString();
        foreach (var table in new[] { "\"Users\"", "\"UserRoles\"", "\"Roles\"", "\"Sessions\"", "\"Organizations\"", "\"Operations\"", "\"CashAccess\"" })
            Assert.Contains(table, sql);
        // Один оператор: нет разделителя команд и нет split-query.
        Assert.DoesNotContain(";", sql.Replace("\r", "").Split('\n').Where(line => !line.TrimStart().StartsWith("--")).Aggregate("", (a, l) => a + l));
    }

    [Fact]
    public void SnapshotDoesNotReadHeavySessionColumns()
    {
        using var db = Db();
        var sql = AccessSnapshot.Query(db, Guid.NewGuid(), null, null, null).ToQueryString();
        Assert.DoesNotContain("\"UserAgent\"", sql);
        Assert.DoesNotContain("\"PasswordHash\"", sql);
        Assert.DoesNotContain("\"TotpSecret\"", sql);
    }
}
