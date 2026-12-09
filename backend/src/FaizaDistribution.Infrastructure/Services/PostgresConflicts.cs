using Npgsql;

namespace FaizaDistribution.Infrastructure;

/// <summary>
/// F-027: классификация конфликтов PostgreSQL. Конфликт сериализации (40001) и взаимоблокировка (40P01) —
/// временные: транзакция целиком откатывается, повтор того же запроса безопасен. Пишущие операции здесь
/// НЕ повторяются автоматически: клиент получает 409 и повторяет запрос с тем же RequestKey (идемпотентность
/// проверяется сервисами). Нарушение уникальности (23505) — не временный конфликт, повтор не поможет.
/// </summary>
public static class PostgresConflicts
{
    /// <summary>Первое <see cref="PostgresException"/> в цепочке InnerException (EF и Npgsql оборачивают ошибку сервера).</summary>
    public static PostgresException? Find(Exception? exception)
    {
        for (var current = exception; current is not null; current = current.InnerException)
            if (current is PostgresException postgres) return postgres;
        return null;
    }

    /// <summary>40001 или 40P01 в любой точке цепочки исключений.</summary>
    public static bool IsTransient(Exception? exception) =>
        Find(exception)?.SqlState is PostgresErrorCodes.SerializationFailure or PostgresErrorCodes.DeadlockDetected;

    /// <summary>23505: повтор ключа (RequestKey, номер документа и т. п.).</summary>
    public static bool IsUniqueViolation(Exception? exception) =>
        Find(exception)?.SqlState == PostgresErrorCodes.UniqueViolation;
}
