using FaizaDistribution.Domain;
using FaizaDistribution.Application;
using FaizaDistribution.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Api;

public static partial class ApiEndpoints
{
static void MapTransfer(WebApplication app, IConfiguration configuration)
{
app.MapPost("/api/transfers", [Authorize(Roles = Admin + "," + Accountant + ",cashier")] async (CashTransferInput x, HttpContext ctx, ITransferService transfers) =>
{
    var result = await transfers.Create(x, ctx.UserId(), ctx.RequestAborted);
    return result.Replayed ? Results.Ok(TransferView(result.Transfer)) : Results.Created($"/api/transfers/{result.Transfer.Id}", TransferView(result.Transfer));
});
app.MapGet("/api/transfers", [Authorize] async (HttpContext ctx,CashDb db,ICashboxAccess access,long? cashboxId,DateOnly? from,DateOnly? to,string? status,int page=1,int pageSize=25) =>
{
    if(from.HasValue&&to.HasValue&&from>to)return Results.BadRequest();
    if(status is not null&&!TransferApprovalRules.Statuses.Contains(status))return Results.Problem("Некорректный статус.",statusCode:400);
    var allowed=await access.AllowedCashboxes(ctx.UserId(),ctx.RequestAborted);
    if(!ctx.User.SeesAllBranches()&&!cashboxId.HasValue)throw new BusinessException("Выберите доступную кассу.",400);
    if(cashboxId.HasValue)await access.Require(ctx.UserId(),cashboxId.Value,ctx.RequestAborted);
    var query=db.Transfers.AsNoTracking().Where(t=>allowed.Contains(t.SourceCashboxId)&&allowed.Contains(t.TargetCashboxId)&&(!cashboxId.HasValue||t.SourceCashboxId==cashboxId||t.TargetCashboxId==cashboxId)&&(!from.HasValue||t.Date>=from)&&(!to.HasValue||t.Date<=to)&&(status==null||t.Status==status));
    return await Paged(query.OrderByDescending(t=>t.Date).ThenByDescending(t=>t.Id),page,pageSize,TransferView);
});
app.MapGet("/api/transfers/{id:long}", [Authorize] async (long id,HttpContext ctx,CashDb db,ICashboxAccess access) =>
{
    var transfer=await db.Transfers.AsNoTracking().SingleOrDefaultAsync(t=>t.Id==id,ctx.RequestAborted);
    if(transfer is null)return Results.NotFound();
    await access.Require(ctx.UserId(),transfer.SourceCashboxId,ctx.RequestAborted);
    await access.Require(ctx.UserId(),transfer.TargetCashboxId,ctx.RequestAborted);
    return Results.Ok(TransferView(transfer));
});

// V11 (F-002): очередь согласования переводов. Согласующему (бухгалтер, администратор) — переводы его касс,
// автору — собственные. canDecide = true только для чужого перевода, ожидающего решения.
app.MapGet("/api/transfers/approvals", [Authorize(Roles = Admin + "," + Accountant + "," + Cashier + "," + Auditor + ",director,cfo")] async (HttpContext ctx,CashDb db,ICashboxAccess access,string? status,int page=1,int pageSize=25) =>
{
    status??=TransferApprovalRules.Pending;
    if(status!="all"&&!TransferApprovalRules.Statuses.Contains(status))return Results.Problem("Некорректный статус.",statusCode:400);
    var allowed=await access.AllowedCashboxes(ctx.UserId(),ctx.RequestAborted);
    var me=ctx.UserId();
    var approver=ctx.User.IsInRole(Admin)||ctx.User.IsInRole(Accountant)||ctx.User.IsInRole("director")||ctx.User.IsInRole("cfo");
    var reviewer=approver||ctx.User.IsInRole(Auditor);
    var query=db.Transfers.AsNoTracking().Where(t=>t.RequiredApprovals>0&&allowed.Contains(t.SourceCashboxId)&&allowed.Contains(t.TargetCashboxId)&&(reviewer||t.CreatedBy==me)&&(status=="all"||t.Status==status));
    page=Math.Max(1,page);pageSize=Math.Clamp(pageSize,1,100);
    var total=await query.CountAsync(ctx.RequestAborted);
    var rows=await query.OrderBy(t=>t.CreatedAt).ThenBy(t=>t.Id).Skip((page-1)*pageSize).Take(pageSize).ToListAsync(ctx.RequestAborted);
    var people=await db.Users.AsNoTracking().Where(u=>rows.Select(r=>r.CreatedBy).Contains(u.Id)).ToDictionaryAsync(u=>u.Id,u=>u.FullName,ctx.RequestAborted);
    var mine=await db.TransferDecisions.AsNoTracking().Where(d=>rows.Select(r=>r.Id).Contains(d.TransferId)&&d.ActorId==me&&(d.Action=="approved"||d.Action=="approved_level")).Select(d=>d.TransferId).ToListAsync(ctx.RequestAborted);
    return Results.Ok(new{page,pageSize,total,items=rows.Select(t=>new{transfer=TransferView(t),author=people.GetValueOrDefault(t.CreatedBy),
        canDecide=approver&&t.Status==TransferApprovalRules.Pending&&TransferApprovalRules.CanDecide(t.CreatedBy,me)&&!mine.Contains(t.Id)})});
});
app.MapPost("/api/transfers/{id:long}/approve", [Authorize(Roles = Admin + "," + Accountant + ",director,cfo")] async (long id,TransferDecisionInput? x,HttpContext ctx,ITransferService transfers) =>
    Results.Ok(TransferView((await transfers.Approve(id,x?.Reason,ctx.UserId(),ctx.RequestAborted)).Transfer)));
app.MapPost("/api/transfers/{id:long}/reject", [Authorize(Roles = Admin + "," + Accountant + ",director,cfo")] async (long id,TransferDecisionInput x,HttpContext ctx,ITransferService transfers) =>
    Results.Ok(TransferView((await transfers.Reject(id,x.Reason,ctx.UserId(),ctx.RequestAborted)).Transfer)));
app.MapGet("/api/transfers/{id:long}/history", [Authorize] async (long id,HttpContext ctx,CashDb db,ICashboxAccess access) =>
{
    var transfer=await db.Transfers.AsNoTracking().SingleOrDefaultAsync(t=>t.Id==id,ctx.RequestAborted);
    if(transfer is null)return Results.NotFound();
    await access.Require(ctx.UserId(),transfer.SourceCashboxId,ctx.RequestAborted);
    await access.Require(ctx.UserId(),transfer.TargetCashboxId,ctx.RequestAborted);
    var decisions=await db.TransferDecisions.AsNoTracking().Where(d=>d.TransferId==id).OrderBy(d=>d.Id).ToListAsync(ctx.RequestAborted);
    var people=await db.Users.AsNoTracking().Where(u=>decisions.Select(d=>d.ActorId).Contains(u.Id)).ToDictionaryAsync(u=>u.Id,u=>u.FullName,ctx.RequestAborted);
    return Results.Ok(new{transfer=TransferView(transfer),decisions=decisions.Select(d=>new{d.Id,d.Action,d.ActorId,actor=people.GetValueOrDefault(d.ActorId),d.Reason,d.Amount,timestampUtc=Sessions.Utc(d.CreatedAt)})});
});

// Порог согласования переводов: читают финансовые роли, меняет только администратор (изменение аудируется).
app.MapGet("/api/settings/transfer-approval", [Authorize(Roles = Admin + "," + Accountant + "," + Manager + "," + Auditor)] async (CashDb db,HttpContext ctx) =>
    Results.Ok(new{threshold=await db.Organizations.Select(o=>o.TransferApprovalThreshold).SingleAsync(ctx.RequestAborted)}));
app.MapPut("/api/settings/transfer-approval", [Authorize(Roles = Admin + ",chief_accountant")] async (TransferApprovalSettingsInput x,CashDb db,Audit audit,HttpContext ctx) =>
{
    if(!TransferApprovalRules.ValidThreshold(x.Threshold))return Results.Problem("Порог должен быть положительной суммой с точностью до дирама.",statusCode:400);
    var org=await db.Organizations.SingleAsync(ctx.RequestAborted);
    var before=org.TransferApprovalThreshold;
    org.TransferApprovalThreshold=x.Threshold;
    await db.SaveChangesAsync(ctx.RequestAborted);
    await audit.Add(ctx.UserId(),"transfer_approval_threshold_updated","organization",org.Id,new{before,after=org.TransferApprovalThreshold});
    return Results.Ok(new{threshold=org.TransferApprovalThreshold});
});
}
}
