using System.Security.Cryptography;
using System.Text.Json;
using FaizaDistribution.Application;
using FaizaDistribution.Domain;
using FaizaDistribution.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Api;

public static partial class ApiEndpoints
{
    internal static readonly Dictionary<string, string> HrAuditActions = new()
    {
        ["hr_profile_viewed"] = "Просмотр кадровой карточки с чувствительными данными",
        ["hr_profile_updated"] = "Изменена кадровая карточка сотрудника",
        ["hr_leave_added"] = "Добавлен отпуск сотрудника",
        ["hr_document_uploaded"] = "Загружено резюме сотрудника",
        ["hr_document_downloaded"] = "Скачано резюме сотрудника",
        ["hr_employee_dismissed"] = "Сотрудник уволен",
    };

    internal static readonly Dictionary<string, string> HrAuditEntities = new() { ["employee"] = "Кадровая карточка" };

    const string HrReaders = "admin,hr,director,branch_manager,superadmin";

    /// <summary>
    /// Права на кадровые данные. Запись — «Кадры» и супер-администратор; полное чтение (паспорт, ИНН, оклад, отпуска) — они же и директор;
    /// трудовые поля без чувствительных данных — ещё администратор и руководитель филиала (только своего).
    /// Сотрудник видит в своей карточке только трудовые поля; личные телефоны и адрес доступны кадровым ролям.
    /// </summary>
    sealed record HrAccess(bool Write, bool Full, bool Employment, bool BranchLimited);

    static HrAccess HrRights(HttpContext ctx)
    {
        var u = ctx.User;
        var write = u.IsInRole("hr") || u.IsInRole("superadmin");
        var full = write || u.IsInRole("director");
        var employment = full || u.IsInRole("admin") || u.IsInRole("branch_manager");
        return new HrAccess(write, full, employment, employment && !full && !u.IsInRole("admin"));
    }

    static async Task<(HrAccess Rights, bool Self, bool Full)> HrResolve(HttpContext ctx, CashDb db, ICashboxAccess access, Guid userId, EmployeeProfile? profile)
    {
        var rights = HrRights(ctx);
        var self = userId == ctx.UserId();
        if (rights.Full) return (rights, self, true);
        if (self) return (rights, true, false);
        if (!rights.Employment) throw new BusinessException("Нет доступа к кадровой карточке.", 403);
        if (rights.BranchLimited)
        {
            var branches = await BranchScope.Allowed(ctx, db, access) ?? [];
            if (profile?.BranchId is not { } own || !branches.Contains(own)) throw new BusinessException("Нет доступа к кадровой карточке сотрудника другого филиала.", 403);
        }
        return (rights, false, false);
    }

    static string HrDate(DateOnly? d) => d?.ToString("yyyy-MM-dd") ?? "";

    static void HrHistory(CashDb db, Guid userId, Guid actor, string kind, string? oldValue, string? newValue, string? note = null)
    {
        if (oldValue == newValue) return;
        db.EmployeeHistory.Add(new EmployeeHistory { UserId = userId, Kind = kind, OldValue = oldValue, NewValue = newValue, Note = note, ChangedBy = actor });
    }

    static async Task<IResult> HrCard(HttpContext ctx, CashDb db, ICashboxAccess access, HrProtector protector, Audit audit, Guid userId, bool reveal)
    {
        var user = await db.Users.AsNoTracking().SingleOrDefaultAsync(x => x.Id == userId, ctx.RequestAborted);
        if (user is null) throw new BusinessException("Сотрудник не найден.", 404);
        var profile = await db.EmployeeProfiles.AsNoTracking().SingleOrDefaultAsync(x => x.UserId == userId, ctx.RequestAborted);
        var (rights, self, full) = await HrResolve(ctx, db, access, userId, profile);
        var p = profile ?? new EmployeeProfile { UserId = userId, Position = user.Position };
        var branchName = p.BranchId is { } b ? await db.Branches.Where(x => x.Id == b).Select(x => x.Name).SingleOrDefaultAsync(ctx.RequestAborted) : null;
        var employment = new
        {
            p.Position, p.Department, p.BranchId, branchName, hireDate = p.HireDate, p.ContractType, p.EmploymentStatus,
        };
        if (!full)
            return Results.Ok(new { userId, user.FullName, user.EmployeeCode, active = user.Active, canWrite = false, level = "employment", employment });
        object? sensitive = null;
        if (reveal)
        {
            sensitive = new { passport = protector.Unprotect(p.PassportProtected), taxId = protector.Unprotect(p.TaxIdProtected), salary = protector.Unprotect(p.SalaryProtected) };
            await audit.Add(ctx.UserId(), "hr_profile_viewed", "employee", null, new { userId, self });
        }
        var resume = await db.EmployeeDocuments.AsNoTracking().Where(x => x.UserId == userId && x.Kind == "resume").OrderByDescending(x => x.UploadedAt)
            .Select(x => new { x.FileName, size = x.Data.Length, x.UploadedAt }).FirstOrDefaultAsync(ctx.RequestAborted);
        return Results.Ok(new
        {
            userId, user.FullName, user.EmployeeCode, active = user.Active, user.Login, email = user.Email,
            canWrite = rights.Write, level = "full",
            personal = new { p.BirthDate, p.Phone, p.Phone2, p.PersonalEmail, p.Address, p.EmergencyName, p.EmergencyPhone, p.EmergencyRelation,
                hasPassport = p.PassportProtected != null, hasTaxId = p.TaxIdProtected != null },
            employment = new { employment.Position, employment.Department, employment.BranchId, employment.branchName, employment.hireDate, employment.ContractType, employment.EmploymentStatus,
                p.DismissalDate, p.DismissalReason, hasSalary = p.SalaryProtected != null },
            resumeData = new { education = JsonSerializer.Deserialize<JsonElement>(p.Education), experience = JsonSerializer.Deserialize<JsonElement>(p.Experience), p.Skills, file = resume },
            sensitive,
        });
    }

    static void MapHr(WebApplication app)
    {
        app.MapGet("/api/hr/me", [Authorize] (HttpContext ctx, CashDb db, ICashboxAccess access, HrProtector protector, Audit audit, bool reveal = false) =>
            HrCard(ctx, db, access, protector, audit, ctx.UserId(), reveal));

        app.MapGet("/api/hr/employees", [Authorize(Roles = HrReaders)] async (HttpContext ctx, CashDb db, ICashboxAccess access, string? q = null, long? branch = null, string? status = null, int page = 1, int pageSize = 25) =>
        {
            if (q?.Length > 160 || q?.Contains('\0') == true) throw new BusinessException("Некорректный поисковый запрос.", 400);
            if (status is not null && !HrRules.Statuses.Contains(status)) throw new BusinessException("Неизвестный статус занятости.", 400);
            var rights = HrRights(ctx);
            if (!rights.Employment) throw new BusinessException("Нет доступа к кадровым данным.", 403);
            var rows = from u in db.Users.AsNoTracking()
                       join pr in db.EmployeeProfiles.AsNoTracking() on u.Id equals pr.UserId into pp
                       from p in pp.DefaultIfEmpty()
                       select new { u.Id, u.FullName, u.EmployeeCode, u.Active, Position = p != null ? p.Position : u.Position, Department = p != null ? p.Department : null,
                           BranchId = p != null ? p.BranchId : null, Status = p != null ? p.EmploymentStatus : "active", HireDate = p != null ? p.HireDate : null,
                           ContactsMissing = p == null || p.Phone == null || p.Phone2 == null };
            if (rights.BranchLimited)
            {
                var branches = await BranchScope.Allowed(ctx, db, access) ?? [];
                rows = rows.Where(x => x.BranchId != null && branches.Contains(x.BranchId.Value));
            }
            if (!string.IsNullOrWhiteSpace(q)) { var term = q.Trim(); rows = rows.Where(x => x.FullName.Contains(term) || (x.EmployeeCode ?? "").Contains(term) || (x.Position ?? "").Contains(term)); }
            if (branch.HasValue) rows = rows.Where(x => x.BranchId == branch);
            if (status is not null) rows = rows.Where(x => x.Status == status);
            page = Math.Max(1, page); pageSize = Math.Clamp(pageSize, 1, 100);
            var total = await rows.CountAsync(ctx.RequestAborted);
            var items = await rows.OrderBy(x => x.FullName).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ctx.RequestAborted);
            var names = await db.Branches.AsNoTracking().ToDictionaryAsync(x => x.Id, x => x.Name, ctx.RequestAborted);
            return Results.Ok(new
            {
                page, pageSize, total, canWrite = rights.Write,
                items = items.Select(x => new { userId = x.Id, x.FullName, x.EmployeeCode, x.Active, x.Position, x.Department, x.BranchId,
                    branchName = x.BranchId is { } id ? names.GetValueOrDefault(id) : null, employmentStatus = x.Status, hireDate = x.HireDate, x.ContactsMissing }),
            });
        });

        app.MapGet("/api/hr/employees/{userId:guid}", [Authorize] (Guid userId, HttpContext ctx, CashDb db, ICashboxAccess access, HrProtector protector, Audit audit, bool reveal = false) =>
            HrCard(ctx, db, access, protector, audit, userId, reveal));

        app.MapPut("/api/hr/employees/{userId:guid}", [Authorize(Roles = "hr,superadmin")] async (Guid userId, EmployeeProfileInput input, HttpContext ctx, CashDb db, HrProtector protector, Audit audit) =>
        {
            var today = Local.Today;
            if (HrRules.Validate(input, today) is { } error) throw new BusinessException(error, 400);
            var user = await db.Users.SingleOrDefaultAsync(x => x.Id == userId, ctx.RequestAborted) ?? throw new BusinessException("Сотрудник не найден.", 404);
            if (input.BranchId is { } bid && !await db.Branches.AnyAsync(x => x.Id == bid && x.Active, ctx.RequestAborted)) throw new BusinessException("Филиал не найден или отключён.", 400);
            var actor = ctx.UserId();
            await using var tx = await db.Database.BeginTransactionAsync(ctx.RequestAborted);
            var p = await db.EmployeeProfiles.SingleOrDefaultAsync(x => x.UserId == userId, ctx.RequestAborted);
            var isNew = p is null;
            if (isNew) db.EmployeeProfiles.Add(p = new EmployeeProfile { UserId = userId, Position = user.Position });
            var phone = HrRules.NormalizePhone(input.Phone); var phone2 = HrRules.NormalizePhone(input.Phone2);
            if (p!.Phone is not null && phone is null || p.Phone2 is not null && phone2 is null) throw new BusinessException(HrRules.PhoneCannotBeCleared, 400);
            var changed = new List<string>();
            void Set<T>(string name, T before, T after, Action<T> apply) { if (!EqualityComparer<T>.Default.Equals(before, after)) { apply(after); changed.Add(name); } }
            string? Text(string? v) => string.IsNullOrWhiteSpace(v) ? null : v.Trim();
            Set("birthDate", p.BirthDate, input.BirthDate, v => p.BirthDate = v);
            Set("phone", p.Phone, phone, v => p.Phone = v);
            Set("phone2", p.Phone2, phone2, v => p.Phone2 = v);
            Set("personalEmail", p.PersonalEmail, Text(input.PersonalEmail)?.ToLowerInvariant(), v => p.PersonalEmail = v);
            Set("address", p.Address, Text(input.Address), v => p.Address = v);
            Set("emergencyName", p.EmergencyName, Text(input.EmergencyName), v => p.EmergencyName = v);
            Set("emergencyPhone", p.EmergencyPhone, HrRules.NormalizePhone(input.EmergencyPhone), v => p.EmergencyPhone = v);
            Set("emergencyRelation", p.EmergencyRelation, Text(input.EmergencyRelation), v => p.EmergencyRelation = v);
            if (input.Passport is not null) { p.PassportProtected = protector.Protect(HrRules.NormalizePassport(input.Passport)); changed.Add("passport"); }
            if (input.TaxId is not null) { p.TaxIdProtected = protector.Protect(input.TaxId.Trim()); changed.Add("taxId"); }
            if (input.Salary is not null) { p.SalaryProtected = protector.Protect(HrRules.NormalizeSalary(input.Salary)); changed.Add("salary"); }

            var newPosition = Text(input.Position); var newDepartment = Text(input.Department);
            HrHistory(db, userId, actor, "position", p.Position, newPosition);
            HrHistory(db, userId, actor, "department", p.Department, newDepartment);
            if (p.BranchId != input.BranchId)
            {
                var names = await db.Branches.AsNoTracking().Where(x => x.Id == p.BranchId || x.Id == input.BranchId).ToDictionaryAsync(x => x.Id, x => x.Name, ctx.RequestAborted);
                HrHistory(db, userId, actor, "branch", p.BranchId is { } o ? names.GetValueOrDefault(o) : null, input.BranchId is { } n ? names.GetValueOrDefault(n) : null);
            }
            Set("position", p.Position, newPosition, v => p.Position = v);
            Set("department", p.Department, newDepartment, v => p.Department = v);
            Set("branchId", p.BranchId, input.BranchId, v => p.BranchId = v);
            Set("hireDate", p.HireDate, input.HireDate, v => p.HireDate = v);
            var contract = input.ContractType ?? p.ContractType;
            Set("contractType", p.ContractType, contract, v => p.ContractType = v);

            var status = input.EmploymentStatus ?? p.EmploymentStatus;
            var dismissing = status == "dismissed" && p.EmploymentStatus != "dismissed";
            if (status != p.EmploymentStatus) HrHistory(db, userId, actor, "status", p.EmploymentStatus, status, status == "dismissed" ? Text(input.DismissalReason) : null);
            Set("employmentStatus", p.EmploymentStatus, status, v => p.EmploymentStatus = v);
            if (status == "dismissed")
            {
                Set("dismissalDate", p.DismissalDate, input.DismissalDate ?? p.DismissalDate ?? today, v => p.DismissalDate = v);
                Set("dismissalReason", p.DismissalReason, Text(input.DismissalReason), v => p.DismissalReason = v);
            }
            else { p.DismissalDate = null; p.DismissalReason = null; }

            var education = JsonSerializer.Serialize((input.Education ?? []).Select(e => new EmployeeEducationEntry(Text(e.Institution), Text(e.Specialty), e.YearFrom, e.YearTo)));
            var experience = JsonSerializer.Serialize((input.Experience ?? []).Select(e => new EmployeeExperienceEntry(Text(e.Company), Text(e.Position), e.YearFrom, e.YearTo)));
            if (education.Length > 8000 || experience.Length > 8000) throw new BusinessException("Образование и опыт слишком объёмны: сократите описания.", 400);
            Set("education", p.Education, education, v => p.Education = v);
            Set("experience", p.Experience, experience, v => p.Experience = v);
            Set("skills", p.Skills, Text(input.Skills), v => p.Skills = v);
            p.UpdatedAt = DateTime.UtcNow; p.UpdatedBy = actor;
            await db.SaveChangesAsync(ctx.RequestAborted);
            // В журнал попадают только имена изменённых полей, значения (в том числе паспорт, ИНН и оклад) не записываются.
            await audit.Add(actor, "hr_profile_updated", "employee", null, new { userId, created = isNew, fields = changed });
            if (dismissing) await audit.Add(actor, "hr_employee_dismissed", "employee", null, new { userId, date = HrDate(p.DismissalDate) });
            await tx.CommitAsync(ctx.RequestAborted);
            return Results.NoContent();
        });

        app.MapGet("/api/hr/employees/{userId:guid}/history", [Authorize] async (Guid userId, HttpContext ctx, CashDb db, ICashboxAccess access) =>
        {
            if (!await db.Users.AnyAsync(x => x.Id == userId, ctx.RequestAborted)) throw new BusinessException("Сотрудник не найден.", 404);
            var profile = await db.EmployeeProfiles.AsNoTracking().SingleOrDefaultAsync(x => x.UserId == userId, ctx.RequestAborted);
            await HrResolve(ctx, db, access, userId, profile);
            var rows = await db.EmployeeHistory.AsNoTracking().Where(x => x.UserId == userId).OrderByDescending(x => x.ChangedAt).ThenByDescending(x => x.Id).Take(500)
                .Select(x => new { x.Id, x.Kind, x.OldValue, x.NewValue, x.Note, x.ChangedAt, changedBy = db.Users.Where(u => u.Id == x.ChangedBy).Select(u => u.FullName).FirstOrDefault() }).ToListAsync(ctx.RequestAborted);
            return Results.Ok(rows);
        });

        app.MapGet("/api/hr/employees/{userId:guid}/leaves", [Authorize] async (Guid userId, HttpContext ctx, CashDb db, ICashboxAccess access) =>
        {
            var profile = await db.EmployeeProfiles.AsNoTracking().SingleOrDefaultAsync(x => x.UserId == userId, ctx.RequestAborted);
            var (_, self, full) = await HrResolve(ctx, db, access, userId, profile);
            if (!full && !self) throw new BusinessException("Нет доступа к отпускам сотрудника.", 403);
            if (!await db.Users.AnyAsync(x => x.Id == userId, ctx.RequestAborted)) throw new BusinessException("Сотрудник не найден.", 404);
            return Results.Ok(await db.EmployeeLeaves.AsNoTracking().Where(x => x.UserId == userId).OrderByDescending(x => x.StartDate)
                .Select(x => new { x.Id, x.Kind, x.StartDate, x.EndDate, x.Note, x.CreatedAt }).ToListAsync(ctx.RequestAborted));
        });

        app.MapPost("/api/hr/employees/{userId:guid}/leaves", [Authorize(Roles = "hr,superadmin")] async (Guid userId, EmployeeLeaveInput input, HttpContext ctx, CashDb db, Audit audit) =>
        {
            if (HrRules.ValidateLeave(input, Local.Today) is { } error) throw new BusinessException(error, 400);
            if (!await db.Users.AnyAsync(x => x.Id == userId, ctx.RequestAborted)) throw new BusinessException("Сотрудник не найден.", 404);
            if (await db.EmployeeLeaves.AnyAsync(x => x.UserId == userId && x.StartDate <= input.EndDate && x.EndDate >= input.StartDate, ctx.RequestAborted))
                throw new BusinessException("Даты пересекаются с другим отпуском сотрудника.", 409);
            var note = string.IsNullOrWhiteSpace(input.Note) ? null : input.Note.Trim();
            var leave = new EmployeeLeave { UserId = userId, Kind = input.Kind!, StartDate = input.StartDate, EndDate = input.EndDate, Note = note, CreatedBy = ctx.UserId() };
            db.EmployeeLeaves.Add(leave);
            await db.SaveChangesAsync(ctx.RequestAborted);
            await audit.Add(ctx.UserId(), "hr_leave_added", "employee", leave.Id, new { userId, leave.Kind, start = HrDate(leave.StartDate), end = HrDate(leave.EndDate) });
            return Results.Created($"/api/hr/employees/{userId}/leaves", new { leave.Id, leave.Kind, leave.StartDate, leave.EndDate, leave.Note, leave.CreatedAt });
        });

        app.MapPost("/api/hr/employees/{userId:guid}/resume", [Authorize(Roles = "hr,superadmin")] async (Guid userId, HttpContext ctx, CashDb db, Audit audit, string? name = null) =>
        {
            if (!await db.Users.AnyAsync(x => x.Id == userId, ctx.RequestAborted)) throw new BusinessException("Сотрудник не найден.", 404);
            var body = await ReadLimited(ctx.Request.Body, HrRules.MaxResumeBytes, ctx.RequestAborted);
            if (body is null) throw new BusinessException("Резюме должно быть не больше 5 МБ.", 413);
            var fileName = string.IsNullOrWhiteSpace(name) ? "resume.pdf" : name.Trim();
            if (HrRules.ValidateResume(body, fileName) is { } error) throw new BusinessException(error, 400);
            var hash = Convert.ToHexStringLower(SHA256.HashData(body));
            var doc = new EmployeeDocument { UserId = userId, FileName = fileName, Data = body, Sha256 = hash, UploadedBy = ctx.UserId() };
            db.EmployeeDocuments.Add(doc);
            await db.SaveChangesAsync(ctx.RequestAborted);
            await audit.Add(ctx.UserId(), "hr_document_uploaded", "employee", doc.Id, new { userId, fileName, bytes = body.Length, sha256 = hash });
            return Results.Ok(new { doc.FileName, size = body.Length, doc.UploadedAt });
        });

        app.MapGet("/api/hr/employees/{userId:guid}/resume", [Authorize] async (Guid userId, HttpContext ctx, CashDb db, ICashboxAccess access, Audit audit) =>
        {
            var profile = await db.EmployeeProfiles.AsNoTracking().SingleOrDefaultAsync(x => x.UserId == userId, ctx.RequestAborted);
            var (_, _, full) = await HrResolve(ctx, db, access, userId, profile);
            if (!full) throw new BusinessException("Нет доступа к резюме сотрудника.", 403);
            var doc = await db.EmployeeDocuments.AsNoTracking().Where(x => x.UserId == userId && x.Kind == "resume").OrderByDescending(x => x.UploadedAt).ThenByDescending(x => x.Id).FirstOrDefaultAsync(ctx.RequestAborted);
            if (doc is null) throw new BusinessException("Резюме не загружено.", 404);
            await audit.Add(ctx.UserId(), "hr_document_downloaded", "employee", doc.Id, new { userId });
            ctx.Response.Headers.CacheControl = "no-store";
            ctx.Response.Headers.XContentTypeOptions = "nosniff";
            ctx.Response.Headers.ContentSecurityPolicy = "default-src 'none'; sandbox";
            return Results.File(doc.Data, "application/pdf", doc.FileName);
        });
    }
}
