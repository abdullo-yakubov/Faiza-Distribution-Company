using System.Globalization;
using System.Text.RegularExpressions;
using FaizaDistribution.Domain;

namespace FaizaDistribution.Application;

/// <summary>Чистые правила кадровой карточки (V11): допустимые значения, форматы и сообщения об ошибках на русском языке.</summary>
public static partial class HrRules
{
    public const int MaxResumeBytes = 5 * 1024 * 1024;
    public static readonly string[] ContractTypes = ["permanent", "fixed_term", "part_time", "contractor"];
    public static readonly string[] Statuses = ["active", "on_leave", "dismissed"];
    public static readonly string[] LeaveKinds = ["vacation", "sick", "unpaid"];

    [GeneratedRegex(@"^\+992\d{9}$")] private static partial Regex PhonePattern();
    [GeneratedRegex(@"^[\p{L}\p{N}][\p{L}\p{N} \-]{3,19}$")] private static partial Regex PassportPattern();
    [GeneratedRegex(@"^\d{9}$")] private static partial Regex TaxIdPattern();
    [GeneratedRegex(@"^[^@\s]+@[^@\s]+\.[^@\s]+$")] private static partial Regex EmailPattern();
    [GeneratedRegex(@"^[\p{L}\p{N}\p{Zs}._()\-]+\.pdf$", RegexOptions.IgnoreCase)] private static partial Regex PdfNamePattern();

    /// <summary>Приводит телефон к виду +992XXXXXXXXX; null — значение пустое или не соответствует формату.</summary>
    public static string? NormalizePhone(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        var digits = new string(raw.Where(c => !(c is ' ' or '-' or '(' or ')')).ToArray());
        return PhonePattern().IsMatch(digits) ? digits : null;
    }

    public static bool BadText(string? value, int max, bool multiline = false) =>
        value is not null && (value.Length > max || value.Any(c => c == '\0' || (char.IsControl(c) && !(multiline && c is '\n' or '\r' or '\t'))));

    /// <summary>Оклад в сомони: неотрицательное число не более чем с двумя знаками. Возвращает нормализованную строку или null.</summary>
    public static string? NormalizeSalary(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        var text = raw.Trim().Replace(',', '.');
        if (!decimal.TryParse(text, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var value)) return null;
        if (value < 0 || value > 9999999999.99m || !Money.IsValidBalance(value)) return null;
        return value.ToString("0.00", CultureInfo.InvariantCulture);
    }

    public const string PrimaryPhoneRequired = "Укажите основной телефон сотрудника.";
    public const string SecondaryPhoneRequired = "Укажите дополнительный телефон сотрудника.";
    public const string PhoneFormat = "Телефон указывается в формате +992XXXXXXXXX.";
    public const string PhonesMustDiffer = "Основной и дополнительный телефоны должны различаться.";
    public const string PhoneCannotBeCleared = "Сохранённый телефон нельзя удалить, его можно только заменить.";

    /// <summary>Контакты нового сотрудника: оба номера обязательны, в формате Таджикистана и различаются. null — всё верно.</summary>
    public static string? ValidateNewContacts(string? phone, string? phone2)
    {
        if (string.IsNullOrWhiteSpace(phone)) return PrimaryPhoneRequired;
        if (string.IsNullOrWhiteSpace(phone2)) return SecondaryPhoneRequired;
        var first = NormalizePhone(phone);
        var second = NormalizePhone(phone2);
        if (first is null || second is null) return PhoneFormat;
        return first == second ? PhonesMustDiffer : null;
    }

    /// <summary>Структурированный адрес при приёме; null означает некорректные или неполные поля.</summary>
    public static string? FormatAddress(string? city, string? street, string? building, string? apartment)
    {
        var parts = new[] { city?.Trim(), street?.Trim(), building?.Trim(), apartment?.Trim() };
        if (parts.Take(3).Any(string.IsNullOrWhiteSpace) || parts.Any(x => x is not null && (x.Contains(',') || x.Any(char.IsControl)))) return null;
        if (parts[0]!.Length > 80 || parts[1]!.Length > 120 || parts[2]!.Length > 30 || parts[3]?.Length > 20) return null;
        var address = $"г. {parts[0]}, ул. {parts[1]}, д. {parts[2]}" + (string.IsNullOrWhiteSpace(parts[3]) ? "" : $", кв. {parts[3]}");
        return address.Length <= 300 ? address : null;
    }

    public static string? NormalizePassport(string? raw) => raw is null ? null : Regex.Replace(raw.Trim(), @"\s+", " ");

    /// <summary>Проверяет карточку; возвращает первое сообщение об ошибке или null.</summary>
    public static string? Validate(EmployeeProfileInput x, DateOnly today)
    {
        foreach (var (value, max) in new (string?, int)[] { (x.Address, 300), (x.EmergencyName, 160), (x.EmergencyRelation, 60), (x.Position, 120), (x.Department, 120), (x.DismissalReason, 500), (x.PersonalEmail, 254) })
            if (BadText(value, max)) return "Проверьте длину текстовых полей: адрес до 300, ФИО контакта до 160, должность и подразделение до 120 символов, без служебных символов.";
        if (BadText(x.Skills, 2000, true)) return "Навыки — не длиннее 2000 символов, без служебных символов.";
        foreach (var phone in new[] { x.Phone, x.Phone2, x.EmergencyPhone })
            if (!string.IsNullOrWhiteSpace(phone) && NormalizePhone(phone) is null) return PhoneFormat;
        if (NormalizePhone(x.Phone) is { } main && main == NormalizePhone(x.Phone2)) return PhonesMustDiffer;
        if (!string.IsNullOrWhiteSpace(x.PersonalEmail) && !EmailPattern().IsMatch(x.PersonalEmail.Trim())) return "Укажите корректный адрес электронной почты.";
        if (x.BirthDate is { } birth && (birth < new DateOnly(1930, 1, 1) || birth > today.AddYears(-16))) return "Дата рождения указана неверно: сотруднику должно быть не меньше 16 лет.";
        if (x.HireDate is { } hire && (hire < new DateOnly(1990, 1, 1) || hire > today.AddYears(1))) return "Дата приёма на работу указана неверно.";
        if (x.HireDate is { } h && x.DismissalDate is { } d && d < h) return "Дата увольнения не может быть раньше даты приёма.";
        if (x.DismissalDate is { } dd && dd > today) return "Дата увольнения не может быть в будущем.";
        if (!string.IsNullOrEmpty(x.Passport) && !PassportPattern().IsMatch(NormalizePassport(x.Passport)!)) return "Паспорт: серия и номер, 4–20 букв и цифр.";
        if (!string.IsNullOrEmpty(x.TaxId) && !TaxIdPattern().IsMatch(x.TaxId.Trim())) return "ИНН состоит из 9 цифр.";
        if (!string.IsNullOrWhiteSpace(x.Salary) && NormalizeSalary(x.Salary) is null) return "Оклад — неотрицательное число не более чем с двумя знаками после запятой.";
        if (x.ContractType is not null && !ContractTypes.Contains(x.ContractType)) return "Неизвестный тип договора.";
        if (x.EmploymentStatus is not null && !Statuses.Contains(x.EmploymentStatus)) return "Неизвестный статус занятости.";
        if (x.EmploymentStatus == "dismissed" && string.IsNullOrWhiteSpace(x.DismissalReason)) return "Укажите причину увольнения.";
        if (x.Education is { Count: > 20 } || x.Experience is { Count: > 20 }) return "Образование и опыт — не более 20 записей в каждом списке.";
        foreach (var e in x.Education ?? [])
            if (BadText(e.Institution, 160) || BadText(e.Specialty, 160) || BadYears(e.YearFrom, e.YearTo, today)) return "Образование: проверьте названия (до 160 символов) и годы.";
        foreach (var e in x.Experience ?? [])
            if (BadText(e.Company, 160) || BadText(e.Position, 120) || BadYears(e.YearFrom, e.YearTo, today)) return "Опыт работы: проверьте названия и годы.";
        return null;
    }

    static bool BadYears(int? from, int? to, DateOnly today) =>
        from is { } f && (f < 1940 || f > today.Year) || to is { } t && (t < 1940 || t > today.Year + 8) || from is { } a && to is { } b && b < a;

    /// <summary>Проверяет отпуск; null — всё верно.</summary>
    public static string? ValidateLeave(EmployeeLeaveInput x, DateOnly today)
    {
        if (x.Kind is null || !LeaveKinds.Contains(x.Kind)) return "Укажите вид отпуска: ежегодный, больничный или без содержания.";
        if (x.StartDate < new DateOnly(1990, 1, 1) || x.StartDate > today.AddYears(2) || x.EndDate < x.StartDate) return "Проверьте даты отпуска: окончание не может быть раньше начала.";
        if (x.EndDate.DayNumber - x.StartDate.DayNumber > 365) return "Отпуск не может быть длиннее одного года.";
        if (BadText(x.Note, 500)) return "Примечание — не длиннее 500 символов, без служебных символов.";
        return null;
    }

    /// <summary>Проверка резюме: размер, сигнатура PDF и отсутствие активного содержимого.</summary>
    public static string? ValidateResume(byte[] data, string? fileName)
    {
        if (data.Length == 0) return "Файл резюме пуст.";
        if (data.Length > MaxResumeBytes) return "Резюме должно быть не больше 5 МБ.";
        if (data.Length < 8 || data[0] != 0x25 || data[1] != 0x50 || data[2] != 0x44 || data[3] != 0x46 || data[4] != 0x2D) return "Файл не является PDF.";
        var text = System.Text.Encoding.Latin1.GetString(data);
        if (!text.Contains("%%EOF", StringComparison.Ordinal)) return "PDF повреждён: нет признака конца файла.";
        if (text.Contains("/JavaScript", StringComparison.Ordinal) || text.Contains("/JS", StringComparison.Ordinal) || text.Contains("/Launch", StringComparison.Ordinal))
            return "PDF с активным содержимым (скрипты) загружать нельзя.";
        if (fileName is not null && (fileName.Length > 200 || BadText(fileName, 200) || !PdfNamePattern().IsMatch(fileName))) return "Некорректное имя файла: нужен файл .pdf.";
        return null;
    }
}
