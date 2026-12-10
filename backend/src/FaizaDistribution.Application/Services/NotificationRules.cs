using FaizaDistribution.Domain;

namespace FaizaDistribution.Application;

/// <summary>
/// Чистые правила уведомлений: уровни важности, срочные виды (со звуком), поздно не закрытая смена,
/// скорый срок годности, состояние резервной копии и тихие часы. Данные берёт эндпоинт, решения принимает этот класс.
/// </summary>
public static class NotificationRules
{
    public const string Urgent = "urgent", Warning = "warning", Info = "info";
    public const string ApprovalPending = "approval_pending", SecurityFailedLogins = "security_failed_logins", SecurityNewDevice = "security_new_device",
        ShiftDifferencePending = "shift_difference_pending", ShiftOpenLate = "shift_open_late", CashLimit = "cash_limit", OverdueSettlement = "overdue_settlement",
        TransitIncoming = "transit_incoming", LotExpiring = "lot_expiring", LowStock = "low_stock", BackupProblem = "backup_problem", Automation = "automation";

    public const int ShiftCloseHour = 18, ExpiryDays = 14, BackupMaxAgeHours = 24, MaxPerKind = 50, SecurityWindowHours = 24;

    /// <summary>Срочными (со звуком и всплывающим сообщением) считаются только согласования и безопасность.</summary>
    public static string Severity(string kind) => kind switch
    {
        ApprovalPending or SecurityFailedLogins or SecurityNewDevice => Urgent,
        LowStock => Info,
        _ => Warning,
    };

    public static bool IsUrgent(string severity) => severity == Urgent;

    /// <summary>Стабильный ключ: по нему клиент помнит прочитанное и отличает новое уведомление от старого.</summary>
    public static string Id(string kind, object key) => kind + ":" + key;

    public static DateTime LocalNow(DateTime utc) => TimeZoneInfo.ConvertTimeBySystemTimeZoneId(DateTime.SpecifyKind(utc, DateTimeKind.Utc), BusinessClock.TimeZoneId);

    /// <summary>Смена не закрыта: после 18:00 по Душанбе, а смена за прошедший день — всегда.</summary>
    public static bool ShiftOpenTooLong(DateOnly shiftDate, DateTime utcNow)
    {
        var local = LocalNow(utcNow);
        var today = DateOnly.FromDateTime(local);
        return shiftDate < today || shiftDate == today && local.Hour >= ShiftCloseHour;
    }

    /// <summary>Срок годности истёк или наступит в ближайшие 14 дней.</summary>
    public static bool ExpiresSoon(DateOnly? expiry, DateOnly today) => expiry is { } e && e.DayNumber - today.DayNumber <= ExpiryDays;

    public static bool BelowMinimum(decimal available, decimal minStock) => minStock > 0 && available < minStock;

    /// <summary>Проблема резервной копии: failed — последняя попытка неудачна; stale — успешной копии нет или она старше суток.</summary>
    public static string? BackupIssue(string status, DateTime? lastSuccessfulUtc, DateTime utcNow)
    {
        if (status == "failed") return "failed";
        if (lastSuccessfulUtc is null || utcNow - lastSuccessfulUtc.Value > TimeSpan.FromHours(BackupMaxAgeHours)) return "stale";
        return null;
    }

    /// <summary>Тихие часы в минутах от полуночи; интервал может переходить через полночь, равные границы — тихих часов нет.</summary>
    public static bool InQuietHours(int fromMinutes, int toMinutes, int nowMinutes) =>
        fromMinutes == toMinutes ? false : fromMinutes < toMinutes ? nowMinutes >= fromMinutes && nowMinutes < toMinutes : nowMinutes >= fromMinutes || nowMinutes < toMinutes;
}
