namespace FaizaDistribution.Domain;

/// <summary>
/// F-013: служебная учётная запись Integration API v1 (1С и другие системы). Клиент действует от имени
/// закреплённого сотрудника (его роли и доступ к кассам), но только в пределах выданных областей (scopes)
/// и только для своей системы. Секрет хранится как SHA-256 хеш; открытое значение показывается один раз.
/// При ротации прежний секрет действует до <see cref="PreviousSecretExpiresAt"/> — не более двух секретов сразу.
/// </summary>
public class IntegrationClient
{
    public long Id { get; set; }
    /// <summary>Публичный идентификатор клиента (fzc_…), передаётся вместе с секретом.</summary>
    public string ClientId { get; set; } = "";
    public string Name { get; set; } = "";
    /// <summary>Код внешней системы: клиент записывает и читает обмен только этой системы.</summary>
    public string System { get; set; } = "";
    public Guid ServiceUserId { get; set; }
    public string[] Scopes { get; set; } = [];
    public string SecretHash { get; set; } = "";
    /// <summary>Последние символы секрета — чтобы администратор отличал выпуски, не видя значения.</summary>
    public string SecretHint { get; set; } = "";
    public DateTime SecretIssuedAt { get; set; } = DateTime.UtcNow;
    public string? PreviousSecretHash { get; set; }
    public DateTime? PreviousSecretExpiresAt { get; set; }
    public int RateLimitPerMinute { get; set; } = 60;
    public bool Active { get; set; } = true;
    public Guid CreatedBy { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? LastUsedAt { get; set; }
    public DateTime? DeactivatedAt { get; set; }
}
