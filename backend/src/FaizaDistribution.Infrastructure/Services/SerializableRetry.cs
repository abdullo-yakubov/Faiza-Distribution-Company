using Microsoft.EntityFrameworkCore;
namespace FaizaDistribution.Infrastructure;

/// <summary>
/// V11 Phase 03: повтор целой Serializable-транзакции при сбое сериализации (40001) или взаимной блокировке (40P01).
/// Замер на 100 000 документов показал, что проведения в РАЗНЫЕ кассы ложно конфликтуют: SSI ставит предикатные
/// блокировки на страницы индексов и на маленькие таблицы целиком (Sequences, Shifts читаются последовательно),
/// а проведение — не-HOT UPDATE, вставляющий записи во все индексы Operations. PostgreSQL рекомендует повторять
/// транзакцию полностью; это безопасно: неудачная попытка откатана целиком, отслеживаемые сущности сбрасываются,
/// а запросы идемпотентны (RequestKey, expectedVersion). Последняя неудача пробрасывается вызывающему (→ 409).
/// Повторы не помогают, когда конкурентов много, поэтому внутри одного процесса API такие транзакции встают в
/// очередь и выполняются по одной. Изоляция и блокировки строк не меняются: при нескольких экземплярах API или
/// пересечении с другими путями записи защитой остаются Serializable и повтор.
/// </summary>
public static class SerializableRetry
{
    public const int MaxAttempts = 6;

    // Очередь денежных записей. Метод attempt не должен снова вызывать Run: семафор не реентерабелен.
    private static readonly SemaphoreSlim WriteGate = new(1, 1);

    public static async Task<T> Run<T>(CashDb db, Func<Task<T>> attempt, CancellationToken ct)
    {
        for (var n = 1; ; n++)
        {
            try
            {
                await WriteGate.WaitAsync(ct);
                try { return await attempt(); }
                finally { WriteGate.Release(); }
            }
            catch (Exception ex) when (n < MaxAttempts && PostgresConflicts.IsTransient(ex) && !ct.IsCancellationRequested)
            {
                db.ChangeTracker.Clear();
                // Случайная пауза разводит конкурирующие транзакции во времени.
                await Task.Delay(Random.Shared.Next(5, 20) * n, ct);
            }
        }
    }
}
