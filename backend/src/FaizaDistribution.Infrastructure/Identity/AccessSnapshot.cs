using FaizaDistribution.Domain;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Infrastructure;

/// <summary>Состояние сеанса, нужное AccessMiddleware (без UserAgent, IP и прочих тяжёлых полей).</summary>
public sealed class AccessSessionState
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public DateTime LastActivityAt { get; set; }
    public DateTime AbsoluteExpiresAt { get; set; }
    public DateTime? LockedAt { get; set; }
    public DateTime? RevokedAt { get; set; }

    /// <summary>Для правил <see cref="Sessions.IsAlive"/> и <see cref="Sessions.IsLocked"/>.</summary>
    public UserSession ToSession() => new()
    {
        Id = Id, UserId = UserId, LastActivityAt = LastActivityAt, AbsoluteExpiresAt = AbsoluteExpiresAt, LockedAt = LockedAt, RevokedAt = RevokedAt
    };
}

/// <summary>
/// F-026: всё, что AccessMiddleware проверяет на каждом запросе, одной выборкой. Раньше это были отдельные запросы
/// Users, UserRoles, Sessions, Organizations, а для чужой кассы ещё Operations и CashAccess (до 6 обращений к БД).
/// Данные не кэшируются: смена пароля, ролей, блокировка и отзыв сеанса действуют на следующем же запросе.
/// </summary>
public sealed class AccessSnapshot
{
    public bool Active { get; set; }
    public long SessionVersion { get; set; }
    public bool MustChangePassword { get; set; }
    public bool TotpEnabled { get; set; }
    public List<string> Roles { get; set; } = [];
    public AccessSessionState? Session { get; set; }
    public int? IdleLockMinutes { get; set; }
    /// <summary>Касса операции из маршрута /api/operations/{id}; null — операции нет (или id не передан).</summary>
    public long? OperationCashboxId { get; set; }
    /// <summary>Есть назначение CashAccess на кассу операции из маршрута.</summary>
    public bool OperationCashboxAllowed { get; set; }
    /// <summary>Есть назначение CashAccess на явно указанную кассу.</summary>
    public bool CashboxAllowed { get; set; }

    /// <summary>
    /// Один SQL-запрос (роли — LEFT JOIN, сеанс, организация и доступ к кассе — подзапросы). Отсутствующие
    /// cashboxId/operationId передаются как 0: такого Id нет, а решение, проверять ли кассу, принимает вызывающий.
    /// </summary>
    public static IQueryable<AccessSnapshot> Query(CashDb db, Guid userId, Guid? sessionId, long? cashboxId, long? operationId)
    {
        var box = cashboxId ?? 0;
        var op = operationId ?? 0;
        return db.Users.AsNoTracking().Where(u => u.Id == userId).Select(u => new AccessSnapshot
        {
            Active = u.Active,
            SessionVersion = u.SessionVersion,
            MustChangePassword = u.MustChangePassword,
            TotpEnabled = u.TotpEnabled,
            Roles = u.UserRoles.Select(r => r.Role.Code).ToList(),
            Session = db.Sessions.Where(s => s.Id == sessionId).Select(s => new AccessSessionState
            {
                Id = s.Id, UserId = s.UserId, LastActivityAt = s.LastActivityAt, AbsoluteExpiresAt = s.AbsoluteExpiresAt, LockedAt = s.LockedAt, RevokedAt = s.RevokedAt
            }).FirstOrDefault(),
            IdleLockMinutes = db.Organizations.Select(o => (int?)o.IdleLockMinutes).FirstOrDefault(),
            OperationCashboxId = db.Operations.Where(o => o.Id == op).Select(o => (long?)o.CashboxId).FirstOrDefault(),
            OperationCashboxAllowed = db.CashAccess.Any(a => a.UserId == u.Id && db.Operations.Any(o => o.Id == op && o.CashboxId == a.CashboxId)),
            CashboxAllowed = db.CashAccess.Any(a => a.UserId == u.Id && a.CashboxId == box)
        });
    }

    public static Task<AccessSnapshot?> Load(CashDb db, Guid userId, Guid? sessionId, long? cashboxId, long? operationId, CancellationToken ct = default) =>
        Query(db, userId, sessionId, cashboxId, operationId).SingleOrDefaultAsync(ct);
}
