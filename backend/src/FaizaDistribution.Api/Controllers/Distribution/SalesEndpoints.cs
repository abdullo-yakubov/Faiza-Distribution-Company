using FaizaDistribution.Application;
using FaizaDistribution.Infrastructure;
using FaizaDistribution.Infrastructure.Services.Distribution;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Api;

// Продажи V10 (Agent 02): заказы клиентов, резерв, отгрузки, доставка и возвраты. Правила — в SalesService.
public static partial class DistributionApi
{
    private static void MapSales(RouteGroupBuilder api)
    {

        api.MapGet("/sales-orders", async (string? status, long? customerId, string? q, string? sort, HttpContext ctx, CashDb db, int page = 1, int pageSize = 50) =>
        {
            var warehouses = VisibleWarehouses(db, await Branches(ctx, db)).Select(w => w.Id);
            var query = db.SalesOrders.AsNoTracking().Include(o => o.Lines)
                .Where(o => warehouses.Contains(o.WarehouseId) && (status == null || o.Status == status) && (customerId == null || o.CustomerId == customerId));
            if (OwnOrdersOnly(ctx) is { } rep) query = query.Where(o => o.RepresentativeId == rep || o.CreatedBy == rep);
            // V11 (F-020): те же правила, что у остальных ERP-списков — поиск без учёта регистра, неизвестная сортировка — 400.
            var term = ListQuery.Search(q);
            var order = ListQuery.Sort(sort, "id_desc", "id_desc", "date_desc", "date_asc", "amount_desc", "amount_asc");
            if (term is not null)
            {
                var t = term.ToUpper();
                query = query.Where(o => EF.Functions.Collate(o.Number, "und-x-icu").ToUpper().Contains(t) || EF.Functions.Collate(o.Customer.Name, "und-x-icu").ToUpper().Contains(t) || EF.Functions.Collate(o.Note!, "und-x-icu").ToUpper().Contains(t));
            }
            (page, pageSize) = ListQuery.Normalize(page, pageSize);
            var total = await query.CountAsync(ctx.RequestAborted);
            query = order switch
            {
                "date_desc" => query.OrderByDescending(o => o.OrderDate).ThenByDescending(o => o.Id),
                "date_asc" => query.OrderBy(o => o.OrderDate).ThenBy(o => o.Id),
                "amount_asc" => query.OrderBy(o => o.TotalAmount).ThenBy(o => o.Id),
                "amount_desc" => query.OrderByDescending(o => o.TotalAmount).ThenByDescending(o => o.Id),
                _ => query.OrderByDescending(o => o.Id)
            };
            var rows = await query.Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ctx.RequestAborted);
            // V11: названия клиентов страницы отдельным справочником, форма items прежняя.
            var ids = rows.Select(o => o.CustomerId).Distinct().ToArray();
            var customers = await db.Counterparties.AsNoTracking().Where(c => ids.Contains(c.Id)).Select(c => new { c.Id, c.Name }).ToListAsync(ctx.RequestAborted);
            return Results.Ok(new { page, pageSize, total, items = rows.Select(SalesService.View), customers });
        }).RequireAuthorization(p => p.RequireRole(SalesReaders.Split(',')));

        api.MapGet("/sales-orders/{id:long}", async (long id, HttpContext ctx, CashDb db) =>
        {
            var warehouses = VisibleWarehouses(db, await Branches(ctx, db)).Select(w => w.Id);
            var rep = OwnOrdersOnly(ctx);
            var order = await db.SalesOrders.AsNoTracking().Include(o => o.Lines)
                .SingleOrDefaultAsync(o => o.Id == id && warehouses.Contains(o.WarehouseId) && (rep == null || o.RepresentativeId == rep || o.CreatedBy == rep), ctx.RequestAborted);
            if (order is null) return Results.NotFound();
            var shipments = await db.Shipments.AsNoTracking().Include(s => s.Lines).Where(s => s.SalesOrderId == id).OrderBy(s => s.Id).ToListAsync(ctx.RequestAborted);
            var lineIds = order.Lines.Select(l => l.Id).ToArray();
            var reservations = await db.StockReservations.AsNoTracking().Where(r => lineIds.Contains(r.SalesOrderLineId) && r.Status == "active")
                .Select(r => new { r.Id, r.SalesOrderLineId, r.StockBalance.LotId, lot = r.StockBalance.Lot.LotNumber, r.StockBalance.Lot.ExpiryDate, r.StockBalance.LocationId, remaining = r.Quantity - r.ConsumedQuantity })
                .ToListAsync(ctx.RequestAborted);
            return Results.Ok(new { order = SalesService.View(order), reservations, shipments = shipments.Select(SalesService.View) });
        }).RequireAuthorization(p => p.RequireRole(SalesReaders.Split(',')));

        api.MapPost("/sales-orders", async (SalesOrderInput input, HttpContext ctx, CashDb db, SalesService sales) =>
        {
            // Торговый представитель оформляет заказ только на себя.
            if (OwnOrdersOnly(ctx) is { } rep) input = input with { RepresentativeId = rep };
            var (order, created) = await sales.Create(input, ctx.UserId(), await Branches(ctx, db), Local.Today, ctx.RequestAborted);
            return created ? Results.Created($"/api/distribution/sales-orders/{order.Id}", SalesService.View(order)) : Results.Ok(SalesService.View(order));
        }).RequireAuthorization(p => p.RequireRole(SalesWriters.Split(',')));

        api.MapPost("/sales-orders/{id:long}/{action:regex(^(confirm|reserve|release|cancel|close)$)}", async (long id, string action, SalesOrderActionInput input, HttpContext ctx, CashDb db, SalesService sales) =>
        {
            var (actor, branches, ct) = (ctx.UserId(), await Branches(ctx, db), ctx.RequestAborted);
            if (OwnOrdersOnly(ctx) is { } rep && !await db.SalesOrders.AnyAsync(o => o.Id == id && (o.RepresentativeId == rep || o.CreatedBy == rep), ct)) return Results.NotFound();
            var order = action switch
            {
                "confirm" => await sales.Confirm(id, input.ExpectedVersion, actor, branches, ct),
                "reserve" => await sales.Reserve(id, input.ExpectedVersion, actor, branches, Local.Today, ct),
                "release" => await sales.Release(id, input.ExpectedVersion, actor, branches, ct),
                "cancel" => await sales.Cancel(id, input.ExpectedVersion, input.Reason, actor, branches, ct),
                _ => await sales.Close(id, input.ExpectedVersion, input.Reason, actor, branches, ct)
            };
            return Results.Ok(SalesService.View(order));
        }).RequireAuthorization(p => p.RequireRole(SalesWriters.Split(',')));

        api.MapPost("/sales-orders/{id:long}/shipments", async (long id, ShipmentInput input, HttpContext ctx, CashDb db, SalesService sales) =>
        {
            var (shipment, created) = await sales.Ship(id, input, ctx.UserId(), await Branches(ctx, db), Local.Today, ctx.RequestAborted);
            return created ? Results.Created($"/api/distribution/shipments/{shipment.Id}", SalesService.View(shipment)) : Results.Ok(SalesService.View(shipment));
        }).RequireAuthorization(p => p.RequireRole(ShipmentWriters.Split(',')));

        // V11 (F-020): q (номер отгрузки или заказа, клиент), salesOrderId, unassigned (без рейса), sort (id_desc | date_desc | date_asc | amount_desc | amount_asc).
        api.MapGet("/shipments", async (string? status, long? tripId, long? salesOrderId, bool? unassigned, DateOnly? from, DateOnly? to, string? q, string? sort, HttpContext ctx, CashDb db, int page = 1, int pageSize = 50) =>
        {
            var term = ListQuery.Search(q);
            var order = ListQuery.Sort(sort, "id_desc", "id_desc", "date_desc", "date_asc", "amount_desc", "amount_asc");
            var warehouses = VisibleWarehouses(db, await Branches(ctx, db)).Select(w => w.Id);
            var query = db.Shipments.AsNoTracking().Include(s => s.Lines).Where(s => warehouses.Contains(s.WarehouseId) && (status == null || s.Status == status)
                && (tripId == null || s.TripId == tripId) && (salesOrderId == null || s.SalesOrderId == salesOrderId) && (unassigned != true || s.TripId == null)
                && (from == null || s.Date >= from) && (to == null || s.Date <= to));
            // Торговый представитель видит отгрузки только своих заказов — как и сами заказы.
            if (OwnOrdersOnly(ctx) is { } rep) query = query.Where(s => s.SalesOrder.RepresentativeId == rep || s.SalesOrder.CreatedBy == rep);
            if (term is not null) { var t = term.ToUpper(); query = query.Where(s => EF.Functions.Collate(s.Number, "und-x-icu").ToUpper().Contains(t) || EF.Functions.Collate(s.SalesOrder.Number, "und-x-icu").ToUpper().Contains(t) || EF.Functions.Collate(s.SalesOrder.Customer.Name, "und-x-icu").ToUpper().Contains(t)); }
            (page, pageSize) = ListQuery.Normalize(page, pageSize);
            var total = await query.CountAsync(ctx.RequestAborted);
            query = order switch
            {
                "date_desc" => query.OrderByDescending(s => s.Date).ThenByDescending(s => s.Id),
                "date_asc" => query.OrderBy(s => s.Date).ThenBy(s => s.Id),
                "amount_desc" => query.OrderByDescending(s => s.Amount).ThenByDescending(s => s.Id),
                "amount_asc" => query.OrderBy(s => s.Amount).ThenBy(s => s.Id),
                _ => query.OrderByDescending(s => s.Id),
            };
            var rows = await query.Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ctx.RequestAborted);
            var orders = rows.Select(s => s.SalesOrderId).Distinct().ToArray();
            // Форма items не меняется (обратная совместимость); номера заказов и клиенты страницы — отдельным справочником orders.
            var heads = await db.SalesOrders.AsNoTracking().Where(o => orders.Contains(o.Id)).Select(o => new { o.Id, o.Number, customer = o.Customer.Name }).ToListAsync(ctx.RequestAborted);
            return Results.Ok(new { page, pageSize, total, items = rows.Select(SalesService.View), orders = heads });
        }).RequireAuthorization(p => p.RequireRole(SalesReaders.Split(',')));

        // V11 (F-018, F-020): журнал возвратов клиентов по видимым складам. q (номер возврата или отгрузки, причина), from, to, sort, page, pageSize.
        api.MapGet("/customer-returns", async (DateOnly? from, DateOnly? to, bool? fromRoute, string? q, string? sort, HttpContext ctx, CashDb db, int page = 1, int pageSize = 50) =>
        {
            var term = ListQuery.Search(q);
            var order = ListQuery.Sort(sort, "id_desc", "id_desc", "date_desc", "date_asc", "amount_desc", "amount_asc");
            var warehouses = VisibleWarehouses(db, await Branches(ctx, db)).Select(w => w.Id);
            var query = db.CustomerReturns.AsNoTracking().Where(r => warehouses.Contains(r.Shipment.WarehouseId)
                && (from == null || r.Date >= from) && (to == null || r.Date <= to) && (fromRoute == null || r.FromRoute == fromRoute));
            if (OwnOrdersOnly(ctx) is { } rep) query = query.Where(r => r.Shipment.SalesOrder.RepresentativeId == rep || r.Shipment.SalesOrder.CreatedBy == rep);
            if (term is not null) { var t = term.ToUpper(); query = query.Where(r => EF.Functions.Collate(r.Number, "und-x-icu").ToUpper().Contains(t) || EF.Functions.Collate(r.Shipment.Number, "und-x-icu").ToUpper().Contains(t) || EF.Functions.Collate(r.Reason, "und-x-icu").ToUpper().Contains(t)); }
            (page, pageSize) = ListQuery.Normalize(page, pageSize);
            var total = await query.CountAsync(ctx.RequestAborted);
            query = order switch
            {
                "date_desc" => query.OrderByDescending(r => r.Date).ThenByDescending(r => r.Id),
                "date_asc" => query.OrderBy(r => r.Date).ThenBy(r => r.Id),
                "amount_desc" => query.OrderByDescending(r => r.Amount).ThenByDescending(r => r.Id),
                "amount_asc" => query.OrderBy(r => r.Amount).ThenBy(r => r.Id),
                _ => query.OrderByDescending(r => r.Id),
            };
            var items = await query.Skip((page - 1) * pageSize).Take(pageSize).Select(r => new
            {
                r.Id, r.Number, r.ShipmentId, shipment = r.Shipment.Number, order = r.Shipment.SalesOrder.Number, customer = r.Shipment.SalesOrder.Customer.Name,
                r.Date, r.Reason, r.FromRoute, r.Amount, r.SettlementId, lines = r.Lines.Count, r.CreatedAt,
            }).ToListAsync(ctx.RequestAborted);
            return Results.Ok(new { page, pageSize, total, items });
        }).RequireAuthorization(p => p.RequireRole(SalesReaders.Split(',')));

        api.MapGet("/shipments/{id:long}", async (long id, HttpContext ctx, CashDb db) =>
        {
            var warehouses = VisibleWarehouses(db, await Branches(ctx, db)).Select(w => w.Id);
            // V11 (F-017): торговый представитель открывает только отгрузки своих заказов — как в списке /shipments.
            var rep = OwnOrdersOnly(ctx);
            var shipment = await db.Shipments.AsNoTracking().Include(s => s.Lines).SingleOrDefaultAsync(s => s.Id == id && warehouses.Contains(s.WarehouseId)
                && (rep == null || s.SalesOrder.RepresentativeId == rep || s.SalesOrder.CreatedBy == rep), ctx.RequestAborted);
            if (shipment is null) return Results.NotFound();
            var returns = await db.CustomerReturns.AsNoTracking().Include(r => r.Lines).Where(r => r.ShipmentId == id).OrderBy(r => r.Id).ToListAsync(ctx.RequestAborted);
            return Results.Ok(new { shipment = SalesService.View(shipment), returns = returns.Select(SalesService.View) });
        }).RequireAuthorization(p => p.RequireRole(SalesReaders.Split(',')));

        api.MapPost("/shipments/{id:long}/deliver", async (long id, DeliveryConfirmationInput input, HttpContext ctx, CashDb db, SalesService sales) =>
            Results.Ok(SalesService.View(await sales.Deliver(id, input, ctx.UserId(), await Branches(ctx, db), ctx.RequestAborted))))
            .RequireAuthorization(p => p.RequireRole(DeliveryWriters.Split(',')));

        api.MapPost("/shipments/{id:long}/returns", async (long id, CustomerReturnInput input, HttpContext ctx, CashDb db, SalesService sales) =>
        {
            var (document, created) = await sales.Return(id, input, ctx.UserId(), await Branches(ctx, db), Local.Today, ctx.RequestAborted);
            return created ? Results.Created($"/api/distribution/shipments/{id}", SalesService.View(document)) : Results.Ok(SalesService.View(document));
        }).RequireAuthorization(p => p.RequireRole(ShipmentWriters.Split(',')));
    }
}
