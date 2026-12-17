using FaizaDistribution.Application;
using FaizaDistribution.Infrastructure;
using FaizaDistribution.Infrastructure.Services.Distribution;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Api;

public static partial class EnterpriseApi
{
    // M09: the driver workspace. Access is by ownership of the trip (Driver.UserId), never by branch.
    static void MapMyTrips(WebApplication app)
    {
        var g = app.MapGroup("/api/distribution/my-trips");

        g.MapGet("", async (HttpContext ctx, CashDb db) =>
        {
            var (me, ct) = (ctx.UserId(), ctx.RequestAborted);
            var since = Local.Today.AddDays(-14);
            var trips = await db.DeliveryTrips.AsNoTracking()
                .Where(t => t.Driver.UserId == me && t.Driver.Active && (t.Status != "completed" && t.Status != "cancelled" || t.Date >= since))
                .OrderByDescending(t => t.Date).Take(50)
                .Select(t => new
                {
                    t.Id, t.Number, t.Date, t.Status, t.Route, t.Note, t.StartOdometer, t.EndOdometer,
                    vehicle = t.Vehicle.PlateNumber + " · " + t.Vehicle.Model,
                    // Delivery details only: no prices or debts.
                    shipments = t.Shipments.OrderBy(s => s.Id).Select(s => new
                    {
                        s.Id, s.Number, s.Status, customer = s.SalesOrder.Customer.Name, contact = s.SalesOrder.Customer.Contact,
                        s.WeightKg, note = s.SalesOrder.Note, s.ReceivedByName, s.DeliveredAt,
                    }).ToList(),
                }).ToListAsync(ct);
            return Results.Ok(trips);
        }).RequirePermission("delivery.read");

        g.MapPost("/{id:long}/status", async (long id, TripStatusInput x, HttpContext ctx, CashDb db, LogisticsService logistics) =>
        {
            await RequireOwnTrip(id, ctx, db);
            if (x.Status?.Trim().ToLowerInvariant() is not ("loading" or "in_progress" or "completed"))
                return Results.Problem("Водитель может начать погрузку, выехать или завершить рейс.", statusCode: 400);
            var trip = await logistics.ChangeStatus(id, x, ctx.UserId(), null, ctx.RequestAborted);
            return Results.Ok(new { trip.Id, trip.Status });
        }).RequirePermission("delivery.execute");

        g.MapPost("/{id:long}/shipments/{shipmentId:long}/deliver", async (long id, long shipmentId, DeliveryConfirmationInput x, HttpContext ctx, CashDb db, SalesService sales) =>
        {
            await RequireOwnTrip(id, ctx, db);
            if (!await db.Shipments.AnyAsync(s => s.Id == shipmentId && s.TripId == id, ctx.RequestAborted)) return Results.NotFound();
            var shipment = await sales.Deliver(shipmentId, x, ctx.UserId(), null, ctx.RequestAborted);
            return Results.Ok(new { shipment.Id, shipment.Status });
        }).RequirePermission("delivery.execute");
    }

    /// <summary>A trip of another driver is reported as missing so that identifiers cannot be probed.</summary>
    static async Task RequireOwnTrip(long id, HttpContext ctx, CashDb db)
    {
        var me = ctx.UserId();
        if (!await db.DeliveryTrips.AnyAsync(t => t.Id == id && t.Driver.UserId == me && t.Driver.Active, ctx.RequestAborted))
            throw new BusinessException("Рейс не найден.", 404);
    }
}
