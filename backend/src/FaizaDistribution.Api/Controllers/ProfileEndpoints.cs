using System.Security.Cryptography;
using FaizaDistribution.Application;
using FaizaDistribution.Domain;
using FaizaDistribution.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Api;

public static partial class ApiEndpoints
{
    internal static readonly Dictionary<string, string> ProfileAuditActions = new()
    {
        ["profile_updated"] = "Изменён профиль сотрудника", ["avatar_updated"] = "Загружено фото профиля", ["avatar_removed"] = "Удалено фото профиля",
    };

    /// <summary>
    /// Личный профиль: сотрудник меняет только фото. Должность, телефоны и роли ведут администратор и кадры.
    /// </summary>
    static void MapProfile(WebApplication app)
    {
        app.MapGet("/api/profile", [Authorize] async (HttpContext ctx, CashDb db) =>
        {
            var id = ctx.UserId();
            var user = await db.Users.AsNoTracking().Include(x => x.UserRoles).ThenInclude(x => x.Role).SingleAsync(x => x.Id == id, ctx.RequestAborted);
            var position = await db.EmployeeProfiles.AsNoTracking().Where(x => x.UserId == id).Select(x => x.Position).SingleOrDefaultAsync(ctx.RequestAborted);
            var avatar = await db.UserAvatars.AsNoTracking().Where(x => x.UserId == id).Select(x => new { x.Sha256, x.UpdatedAt }).SingleOrDefaultAsync(ctx.RequestAborted);
            return Results.Ok(new
            {
                user.Id, user.Login, user.FullName, user.Email, user.EmployeeCode, position,
                roles = user.UserRoles.Select(x => x.Role.Code).OrderBy(x => x).ToArray(), twoFactorEnabled = user.TotpEnabled,
                avatar = avatar is null ? null : new { version = avatar.Sha256[..12], avatar.UpdatedAt },
            });
        });

        app.MapPut("/api/profile", [Authorize] () => Results.Problem("Должность и контакты меняет только администрация в кадровой карточке.", statusCode: 403));

        app.MapPut("/api/profile/avatar", [Authorize] async (HttpContext ctx, CashDb db, Audit audit) =>
        {
            var body = await ReadLimited(ctx.Request.Body, AvatarImage.MaxBytes, ctx.RequestAborted);
            if (body is null) return Results.Problem("Фото должно быть не больше 300 КБ.", statusCode: 413);
            var image = AvatarImage.Inspect(body);
            if (!image.Valid) return Results.Problem(image.Error, statusCode: 400);
            var id = ctx.UserId();
            var hash = Convert.ToHexStringLower(SHA256.HashData(image.Data!));
            var row = await db.UserAvatars.SingleOrDefaultAsync(x => x.UserId == id, ctx.RequestAborted);
            if (row is null) db.UserAvatars.Add(row = new UserAvatar { UserId = id });
            row.ContentType = image.ContentType; row.Data = image.Data!; row.Sha256 = hash; row.Width = image.Width; row.Height = image.Height; row.UpdatedAt = DateTime.UtcNow;
            await db.SaveChangesAsync(ctx.RequestAborted);
            await audit.Add(id, "avatar_updated", "user", null, new { type = image.ContentType, image.Width, image.Height, bytes = image.Data!.Length, sha256 = hash });
            return Results.Ok(new { version = hash[..12], row.UpdatedAt });
        });

        app.MapDelete("/api/profile/avatar", [Authorize] async (HttpContext ctx, CashDb db, Audit audit) =>
        {
            var id = ctx.UserId();
            if (await db.UserAvatars.Where(x => x.UserId == id).ExecuteDeleteAsync(ctx.RequestAborted) > 0)
                await audit.Add(id, "avatar_removed", "user", null, new { });
            return Results.NoContent();
        });

        app.MapGet("/api/users/{id:guid}/avatar", [Authorize] async (Guid id, HttpContext ctx, CashDb db) =>
        {
            var avatar = await db.UserAvatars.AsNoTracking().Where(x => x.UserId == id && db.Users.Any(u => u.Id == id && u.Active))
                .Select(x => new { x.ContentType, x.Data, x.Sha256 }).SingleOrDefaultAsync(ctx.RequestAborted);
            if (avatar is null) return Results.NotFound();
            var etag = "\"" + avatar.Sha256[..16] + "\"";
            ctx.Response.Headers.CacheControl = "private, max-age=300";
            ctx.Response.Headers.ETag = etag;
            ctx.Response.Headers.XContentTypeOptions = "nosniff";
            ctx.Response.Headers.ContentSecurityPolicy = "default-src 'none'; sandbox";
            ctx.Response.Headers.ContentDisposition = "inline; filename=\"avatar\"";
            if (ctx.Request.Headers.IfNoneMatch == etag) return Results.StatusCode(304);
            return Results.Bytes(avatar.Data, avatar.ContentType);
        });
    }

    /// <summary>Читает тело не больше <paramref name="limit"/> байт; null — тело длиннее предела.</summary>
    static async Task<byte[]?> ReadLimited(Stream body, int limit, CancellationToken ct)
    {
        using var buffer = new MemoryStream();
        var chunk = new byte[16 * 1024];
        int read;
        while ((read = await body.ReadAsync(chunk, ct)) > 0)
        {
            if (buffer.Length + read > limit) return null;
            buffer.Write(chunk, 0, read);
        }
        return buffer.ToArray();
    }
}
