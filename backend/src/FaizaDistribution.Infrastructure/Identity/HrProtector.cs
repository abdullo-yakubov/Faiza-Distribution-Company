using System.Security.Cryptography;
using Microsoft.AspNetCore.DataProtection;

namespace FaizaDistribution.Infrastructure;

/// <summary>
/// Шифрование чувствительных кадровых данных (паспорт, ИНН, оклад) в покое. Использует тот же ASP.NET Data Protection,
/// что и секрет 2FA, но отдельное назначение: ключ не применим к другим данным. Пустое значение хранится как null.
/// </summary>
public sealed class HrProtector(IDataProtectionProvider keys)
{
    private readonly IDataProtector protector = keys.CreateProtector("FaizaCash.HrSensitive.v1");

    public string? Protect(string? plain) => string.IsNullOrEmpty(plain) ? null : protector.Protect(plain);

    /// <summary>Расшифровывает значение; при утерянном ключе или повреждении возвращает null, а не исключение.</summary>
    public string? Unprotect(string? cipher)
    {
        if (string.IsNullOrEmpty(cipher)) return null;
        try { return protector.Unprotect(cipher); }
        catch (CryptographicException) { return null; }
    }
}
