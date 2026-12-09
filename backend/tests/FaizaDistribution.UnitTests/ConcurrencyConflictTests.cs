using FaizaDistribution.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Xunit;

namespace FaizaDistribution.UnitTests;

/// <summary>
/// F-027: 40001/40P01 распознаются на любой глубине обёрток EF/Npgsql (→ 409 «Повторите»), а 23505 и прочие
/// ошибки к временным конфликтам не относятся и автоматически не повторяются.
/// </summary>
public class ConcurrencyConflictTests
{
    private static PostgresException Pg(string state) => new("test", "ERROR", "ERROR", state);

    [Theory]
    [InlineData(PostgresErrorCodes.SerializationFailure)]
    [InlineData(PostgresErrorCodes.DeadlockDetected)]
    public void SerializationAndDeadlockAreTransientAtAnyDepth(string state)
    {
        Assert.True(PostgresConflicts.IsTransient(Pg(state)));
        Assert.True(PostgresConflicts.IsTransient(new InvalidOperationException("wrap", Pg(state))));
        Assert.True(PostgresConflicts.IsTransient(new DbUpdateException("save", new InvalidOperationException("tx", Pg(state)))));
    }

    [Fact]
    public void UniqueViolationAndOtherErrorsAreNotTransient()
    {
        Assert.False(PostgresConflicts.IsTransient(Pg(PostgresErrorCodes.UniqueViolation)));
        Assert.True(PostgresConflicts.IsUniqueViolation(new DbUpdateException("save", Pg(PostgresErrorCodes.UniqueViolation))));
        Assert.False(PostgresConflicts.IsTransient(Pg(PostgresErrorCodes.CheckViolation)));
        Assert.False(PostgresConflicts.IsTransient(new InvalidOperationException("no postgres")));
        Assert.False(PostgresConflicts.IsTransient(null));
        Assert.Null(PostgresConflicts.Find(new TimeoutException()));
    }
}

/// <summary>
/// Структурная защита инвариантов проведения после F-024/F-025: Serializable, порядок блокировок
/// операция → касса → смена, расчёт окна через IBalanceService (без выгрузки всего журнала), без автоповтора записи.
/// </summary>
public class LedgerInvariantSourceTests
{
    private static string Source(params string[] parts)
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
            if (File.Exists(Path.Combine(dir.FullName, "backend", "FaizaDistribution.sln")))
                return File.ReadAllText(Path.Combine([dir.FullName, "backend", "src", .. parts]));
        throw new InvalidOperationException("Repository root not found");
    }

    [Fact]
    public void PostingKeepsSerializableIsolationAndLockOrder()
    {
        var text = Source("FaizaDistribution.Infrastructure", "Services", "LedgerService.cs");
        Assert.Contains("BeginTransactionAsync(System.Data.IsolationLevel.Serializable", text);
        var body = text[text.IndexOf("public async Task<object> PostWithinTransaction", StringComparison.Ordinal)..];
        var operation = body.IndexOf("FROM \\\"Operations\\\" WHERE \\\"Id\\\"={id} FOR UPDATE", StringComparison.Ordinal);
        var cashbox = body.IndexOf("FROM \\\"Cashboxes\\\" WHERE \\\"Id\\\"={operation.CashboxId} FOR UPDATE", StringComparison.Ordinal);
        var shift = body.IndexOf("FROM \\\"Shifts\\\" WHERE \\\"CashboxId\\\"={box.Id} AND \\\"Date\\\"={operation.Date} FOR UPDATE", StringComparison.Ordinal);
        Assert.True(operation >= 0 && cashbox > operation && shift > cashbox, $"lock order operation({operation}) → cashbox({cashbox}) → shift({shift})");
        Assert.Contains("balances.PostingWindowAsync(box.Id,operation.Date", body);
        Assert.DoesNotContain("Select(x=>new PostingItem", body);
        Assert.DoesNotContain("ExecutionStrategy", text);
    }

    [Fact]
    public void ExtractedFinanceServicesKeepTransactionsAndLockOrder()
    {
        var receipts = Source("FaizaDistribution.Infrastructure", "Services", "Finance", "RepresentativeReceiptService.cs");
        var accept = receipts[receipts.IndexOf("public async Task<RepresentativeReceipt?> Accept", StringComparison.Ordinal)..];
        Assert.True(accept.IndexOf("IsolationLevel.Serializable", StringComparison.Ordinal) < accept.IndexOf("ledger.PostWithinTransaction", StringComparison.Ordinal));

        var debts = Source("FaizaDistribution.Infrastructure", "Services", "Finance", "DebtDocumentService.cs");
        var allocate = debts[debts.IndexOf("public async Task<Settlement?> Allocate", StringComparison.Ordinal)..];
        var tx = allocate.IndexOf("IsolationLevel.Serializable", StringComparison.Ordinal);
        var operationLock = allocate.IndexOf("FROM \\\"Operations\\\" WHERE \\\"Id\\\"={x.OperationId} FOR UPDATE", StringComparison.Ordinal);
        var settlementLock = allocate.IndexOf("await Lock(id, branchScope, ct)", StringComparison.Ordinal);
        Assert.True(tx >= 0 && operationLock > tx && settlementLock > operationLock, "allocate: Serializable, then operation → settlement");
    }
}
