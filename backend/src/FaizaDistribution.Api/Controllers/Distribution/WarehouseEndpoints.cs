using FaizaDistribution.Application;
using FaizaDistribution.Domain;
using FaizaDistribution.Infrastructure;
using FaizaDistribution.Infrastructure.Services.Distribution;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Api;

public static partial class DistributionApi
{
    static void MapPartners(RouteGroupBuilder api)
    {
        // Профиль партнёра расширяет существующего контрагента (D-004), второго справочника нет.
        // V11 (F-020): q (название, ИНН, контакт, регион), status, sort (name_asc | name_desc), page, pageSize; без page — прежний массив до 1000 строк.
        api.MapGet("/partners", async (string? role, string? segment, string? channel, string? status, string? q, string? sort, int? page, int? pageSize, CashDb db, CancellationToken ct) =>
        {
            var term = ListQuery.Search(q);
            var order = ListQuery.Sort(sort, "name_asc", "name_asc", "name_desc");
            var query = db.Set<PartnerProfile>().AsNoTracking();
            query = role switch
            {
                "customer" => query.Where(p => p.IsCustomer), "supplier" => query.Where(p => p.IsSupplier), "manufacturer" => query.Where(p => p.IsManufacturer),
                null or "" => query, _ => throw new BusinessException("Неизвестная роль партнёра.", 400),
            };
            if (!string.IsNullOrEmpty(segment)) query = query.Where(p => p.Segment == segment);
            if (!string.IsNullOrEmpty(channel)) query = query.Where(p => p.Channel == channel);
            if (!string.IsNullOrEmpty(status)) query = query.Where(p => p.Status == status);
            if (term is not null)
            {
                var t = term.ToUpper();
                query = query.Where(p => EF.Functions.Collate(p.Counterparty.Name, "und-x-icu").ToUpper().Contains(t) || p.Counterparty.TaxCode == term || EF.Functions.Collate(p.Counterparty.Contact!, "und-x-icu").ToUpper().Contains(t) || EF.Functions.Collate(p.Region!, "und-x-icu").ToUpper().Contains(t));
            }
            query = order == "name_desc" ? query.OrderByDescending(p => p.Counterparty.Name).ThenByDescending(p => p.CounterpartyId) : query.OrderBy(p => p.Counterparty.Name).ThenBy(p => p.CounterpartyId);
            return await ListResult(query.Select(p => new
            {
                p.CounterpartyId, name = p.Counterparty.Name, p.Counterparty.TaxCode, p.Counterparty.Contact, counterpartyActive = p.Counterparty.Active,
                p.IsCustomer, p.IsSupplier, p.IsManufacturer, p.PaymentTermsDays, p.CreditLimit, p.Status, p.Note, p.Segment, p.Channel, p.Region, p.Address,
            }), page, pageSize, 1000, ct);
        }).RequireAuthorization(p => p.RequireRole(PartnerReaders.Split(',')));
        // V10.1.1: сводка клиентской базы по ABC-сегментам и каналам продаж (для CRM и маркетинга).
        api.MapGet("/partners/segments", async (CashDb db, CancellationToken ct) =>
        {
            var rows = await db.Set<PartnerProfile>().AsNoTracking().Where(p => p.IsCustomer && p.Status == "active")
                .GroupBy(p => new { p.Segment, p.Channel }).Select(g => new { g.Key.Segment, g.Key.Channel, customers = g.Count() }).ToListAsync(ct);
            return Results.Ok(new { total = rows.Sum(r => r.customers), items = rows.OrderBy(r => r.Segment ?? "Z").ThenBy(r => r.Channel) });
        }).RequireAuthorization(p => p.RequireRole(PartnerReaders.Split(',')));
        MapPartnerInteractions(api);
        api.MapPut("/partners/{counterpartyId:long}",async (long counterpartyId, PartnerProfileInput x, CashDb db, Audit audit, HttpContext ctx) =>
        {
            var ct = ctx.RequestAborted;
            var status = x.Status?.Trim() is { Length: > 0 } s ? s : "active";
            if (status is not ("active" or "suspended" or "closed") || x.PaymentTermsDays is < 0 or > 365 || x.CreditLimit is { } limit && !Money.IsValidBalance(limit))
                throw new BusinessException("Проверьте статус, отсрочку (0–365 дней) и кредитный лимит.", 400);
            if (!x.IsCustomer && !x.IsSupplier && !x.IsManufacturer) throw new BusinessException("Выберите хотя бы одну роль партнёра.", 400);
            var note = Optional(x.Note, 500);
            var segment = Optional(x.Segment, 1)?.ToUpperInvariant();
            var channel = Optional(x.Channel, 12);
            if (segment is not (null or "A" or "B" or "C") || channel is not (null or "traditional" or "modern" or "horeca" or "wholesale"))
                throw new BusinessException("Проверьте сегмент (A, B, C) и канал продаж.", 400);
            var region = Optional(x.Region, 80);
            var address = Optional(x.Address, 200);
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            if (!await db.Counterparties.AnyAsync(c => c.Id == counterpartyId, ct)) return Results.NotFound();
            await Lock(db, "dist-partner:" + counterpartyId, ct);
            var row = await db.Set<PartnerProfile>().FindAsync([counterpartyId], ct);
            var created = row is null;
            row ??= db.Set<PartnerProfile>().Add(new PartnerProfile { CounterpartyId = counterpartyId }).Entity;
            (row.IsCustomer, row.IsSupplier, row.IsManufacturer, row.PaymentTermsDays, row.CreditLimit, row.Status, row.Note, row.UpdatedAt) =
                (x.IsCustomer, x.IsSupplier, x.IsManufacturer, x.PaymentTermsDays, x.CreditLimit, status, note, DateTime.UtcNow);
            (row.Segment, row.Channel, row.Region, row.Address) = (segment, channel, region, address);
            await db.SaveChangesAsync(ct);
            await audit.Add(ctx.UserId(), "dist_partner_saved", "counterparty", counterpartyId, new { created, row.IsCustomer, row.IsSupplier, row.IsManufacturer, row.PaymentTermsDays, row.CreditLimit, row.Status, row.Segment, row.Channel });
            await tx.CommitAsync(ct);
            return Results.Ok(new { row.CounterpartyId, row.IsCustomer, row.IsSupplier, row.IsManufacturer, row.PaymentTermsDays, row.CreditLimit, row.Status, row.Note, row.Segment, row.Channel, row.Region, row.Address });
        }).RequireAuthorization(p => p.RequireRole(Writers.Split(',')));
    }

    static void MapWarehouses(RouteGroupBuilder api)
    {
        api.MapGet("/warehouses", async (HttpContext ctx, CashDb db) =>
        {
            var branches = await Branches(ctx, db);
            return Results.Ok(await VisibleWarehouses(db, branches).AsNoTracking().OrderBy(w => w.Code)
                .Select(w => new { w.Id, w.Code, w.Name, w.BranchId, branch = w.Branch.Name, w.Active, w.Kind, w.VehicleId }).ToListAsync(ctx.RequestAborted));
        }).RequireAuthorization(p => p.RequireRole(StockReaders.Split(',')));
        api.MapPost("/warehouses", async (WarehouseInput x, CashDb db, Audit audit, HttpContext ctx) =>
        {
            var ct = ctx.RequestAborted;
            var code = Code(x.Code);
            var branches = await Branches(ctx, db);
            if (branches is not null && !branches.Contains(x.BranchId)) throw new BusinessException("Нет доступа к филиалу.", 403);
            if (!await db.Branches.AnyAsync(b => b.Id == x.BranchId && b.Active, ct)) throw new BusinessException("Филиал не найден.", 400);
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            await Lock(db, "dist-warehouse:" + code, ct);
            if (await db.Set<Warehouse>().AnyAsync(w => w.Code == code, ct)) throw new BusinessException("Склад с таким кодом уже существует.", 409);
            var kind = string.IsNullOrWhiteSpace(x.Kind) ? "stationary" : x.Kind.Trim();
            if (kind is not ("stationary" or "vehicle") || (kind == "vehicle") != x.VehicleId.HasValue)
                throw new BusinessException("Для склада машины укажите машину; у склада филиала машины нет.", 400);
            if (x.VehicleId is { } vehicle)
            {
                if (!await db.Set<Vehicle>().AnyAsync(v => v.Id == vehicle && v.Active && v.BranchId == x.BranchId, ct)) throw new BusinessException("Машина не найдена в этом филиале.", 400);
                if (await db.Set<Warehouse>().AnyAsync(w => w.VehicleId == vehicle, ct)) throw new BusinessException("У этой машины уже есть мобильный склад.", 409);
            }
            var row = new Warehouse { BranchId = x.BranchId, Code = code, Name = Name(x.Name, 120), Active = x.Active ?? true, Kind = kind, VehicleId = x.VehicleId };
            db.Set<Warehouse>().Add(row);
            await db.SaveChangesAsync(ct);
            await audit.Add(ctx.UserId(), "dist_warehouse_saved", "warehouse", row.Id, new { row.Code, row.Name, row.BranchId, row.Kind, row.VehicleId });
            await tx.CommitAsync(ct);
            return Results.Created($"/api/distribution/warehouses/{row.Id}", new { row.Id, row.Code, row.Name, row.BranchId, row.Active, row.Kind, row.VehicleId });
        }).RequireAuthorization(p => p.RequireRole(Writers.Split(',')));
        api.MapGet("/warehouses/{id:long}/zones", async (long id, HttpContext ctx, CashDb db) =>
        {
            if (!await VisibleWarehouses(db, await Branches(ctx, db)).AnyAsync(w => w.Id == id, ctx.RequestAborted)) return Results.NotFound();
            return Results.Ok(await db.Set<WarehouseZone>().AsNoTracking().Where(z => z.WarehouseId == id).OrderBy(z => z.Code).Select(z => new
            {
                z.Id, z.Code, z.Name, z.StorageCondition, z.Kind, z.Active,
                locations = db.Set<StorageLocation>().Where(l => l.ZoneId == z.Id).OrderBy(l => l.Code).Select(l => new { l.Id, l.Code, l.Active }).ToList(),
            }).ToListAsync(ctx.RequestAborted));
        }).RequireAuthorization(p => p.RequireRole(StockReaders.Split(',')));
        api.MapPost("/warehouses/{id:long}/zones", async (long id, WarehouseZoneInput x, CashDb db, Audit audit, HttpContext ctx) =>
        {
            var ct = ctx.RequestAborted;
            var code = Code(x.Code);
            if (!StorageConditions.Contains(x.StorageCondition) || x.Kind is not ("receiving" or "storage" or "shipping" or "quarantine")) throw new BusinessException("Выберите условия хранения и назначение зоны.", 400);
            if (!await VisibleWarehouses(db, await Branches(ctx, db)).AnyAsync(w => w.Id == id && w.Active, ct)) return Results.NotFound();
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            await Lock(db, $"dist-zone:{id}:{code}", ct);
            if (await db.Set<WarehouseZone>().AnyAsync(z => z.WarehouseId == id && z.Code == code, ct)) throw new BusinessException("Зона с таким кодом уже есть на складе.", 409);
            var row = new WarehouseZone { WarehouseId = id, Code = code, Name = Name(x.Name, 120), StorageCondition = x.StorageCondition, Kind = x.Kind };
            db.Set<WarehouseZone>().Add(row);
            await db.SaveChangesAsync(ct);
            await audit.Add(ctx.UserId(), "dist_zone_saved", "warehouse", id, new { row.Code, row.StorageCondition, row.Kind });
            await tx.CommitAsync(ct);
            return Results.Created($"/api/distribution/warehouses/{id}/zones", new { row.Id, row.Code, row.Name, row.StorageCondition, row.Kind });
        }).RequireAuthorization(p => p.RequireRole(StockWriters.Split(',')));
        api.MapPost("/warehouses/{id:long}/locations", async (long id, StorageLocationInput x, CashDb db, Audit audit, HttpContext ctx) =>
        {
            var ct = ctx.RequestAborted;
            var code = Code(x.Code);
            if (!await VisibleWarehouses(db, await Branches(ctx, db)).AnyAsync(w => w.Id == id && w.Active, ct)) return Results.NotFound();
            if (!await db.Set<WarehouseZone>().AnyAsync(z => z.Id == x.ZoneId && z.WarehouseId == id && z.Active, ct)) throw new BusinessException("Зона не найдена на складе.", 400);
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            await Lock(db, $"dist-location:{id}:{code}", ct);
            if (await db.Set<StorageLocation>().AnyAsync(l => l.WarehouseId == id && l.Code == code, ct)) throw new BusinessException("Ячейка с таким кодом уже есть на складе.", 409);
            var row = new StorageLocation { WarehouseId = id, ZoneId = x.ZoneId, Code = code };
            db.Set<StorageLocation>().Add(row);
            await db.SaveChangesAsync(ct);
            await audit.Add(ctx.UserId(), "dist_location_saved", "warehouse", id, new { row.Code, row.ZoneId });
            await tx.CommitAsync(ct);
            return Results.Created($"/api/distribution/warehouses/{id}/zones", new { row.Id, row.Code, row.ZoneId });
        }).RequireAuthorization(p => p.RequireRole(StockWriters.Split(',')));
    }

    static void MapStock(RouteGroupBuilder api)
    {
        // Сводный остаток: в наличии, в резерве, доступно, карантин, заблокировано, в пути (перемещения между складами).
        // V11 (F-020): q (товар, артикул), sort (product_asc | product_desc | available_asc | available_desc), page, pageSize.
        api.MapGet("/stock", async (long? warehouseId, long? productId, bool? belowMinimum, string? q, string? sort, int? page, int? pageSize, HttpContext ctx, CashDb db) =>
        {
            var ct = ctx.RequestAborted;
            var term = ListQuery.Search(q);
            var order = ListQuery.Sort(sort, "product_asc", "product_asc", "product_desc", "available_asc", "available_desc");
            var warehouses = VisibleWarehouses(db, await Branches(ctx, db)).Select(w => w.Id);
            var balances = db.Set<StockBalance>().AsNoTracking().Where(b => warehouses.Contains(b.WarehouseId));
            if (warehouseId.HasValue) balances = balances.Where(b => b.WarehouseId == warehouseId);
            if (productId.HasValue) balances = balances.Where(b => b.ProductId == productId);
            var rows = await balances.GroupBy(b => new { b.WarehouseId, b.ProductId }).Select(g => new
            {
                g.Key.WarehouseId, g.Key.ProductId,
                onHand = g.Where(b => b.State == "available").Sum(b => b.OnHand),
                reserved = g.Sum(b => b.Reserved),
                quarantine = g.Where(b => b.State == "quarantine").Sum(b => b.OnHand),
                blocked = g.Where(b => b.State == "blocked").Sum(b => b.OnHand),
            }).ToListAsync(ct);
            var transit = await db.Set<StockDocumentLine>().AsNoTracking()
                .Where(l => l.Document.Status == "in_transit" && warehouses.Contains(l.Document.TargetWarehouseId!.Value))
                .GroupBy(l => new { WarehouseId = l.Document.TargetWarehouseId!.Value, l.ProductId }).Select(g => new { g.Key.WarehouseId, g.Key.ProductId, quantity = g.Sum(l => l.Quantity) })
                .ToListAsync(ct);
            var ids = rows.Select(r => r.ProductId).Concat(transit.Select(t => t.ProductId)).Distinct().ToArray();
            var products = await db.Set<Product>().AsNoTracking().Where(p => ids.Contains(p.Id)).ToDictionaryAsync(p => p.Id, ct);
            var keys = rows.Select(r => (r.WarehouseId, r.ProductId)).Union(transit.Select(t => (t.WarehouseId, t.ProductId)))
                .Where(k => (!warehouseId.HasValue || k.WarehouseId == warehouseId) && (!productId.HasValue || k.ProductId == productId));
            var byKey = rows.ToDictionary(x => (x.WarehouseId, x.ProductId));
            var transitByKey = transit.GroupBy(x => (x.WarehouseId, x.ProductId)).ToDictionary(g => g.Key, g => g.Sum(x => x.quantity));
            var result = keys.Select(k =>
            {
                var r = byKey.GetValueOrDefault(k);
                var p = products[k.ProductId];
                var available = (r?.onHand ?? 0) - (r?.reserved ?? 0);
                return new
                {
                    k.WarehouseId, k.ProductId, product = p.Name, p.Sku, unit = p.BaseUnit, onHand = r?.onHand ?? 0, reserved = r?.reserved ?? 0, available,
                    quarantine = r?.quarantine ?? 0, blocked = r?.blocked ?? 0, inTransit = transitByKey.GetValueOrDefault(k),
                    minStock = p.MinStock, belowMinimum = p.MinStock > 0 && available < p.MinStock,
                };
            }).Where(x => (belowMinimum != true || x.belowMinimum)
                && (term == null || x.product.Contains(term, StringComparison.CurrentCultureIgnoreCase) || x.Sku.Contains(term, StringComparison.OrdinalIgnoreCase)));
            var sorted = (order switch
            {
                "product_desc" => result.OrderByDescending(x => x.product).ThenByDescending(x => x.WarehouseId),
                "available_asc" => result.OrderBy(x => x.available).ThenBy(x => x.product),
                "available_desc" => result.OrderByDescending(x => x.available).ThenBy(x => x.product),
                _ => result.OrderBy(x => x.product).ThenBy(x => x.WarehouseId),
            }).ToList();
            return ListResult(sorted, page, pageSize);
        }).RequireAuthorization(p => p.RequireRole(StockReaders.Split(',')));
        // V11 (F-019, F-020): партии по FEFO; expiringDays — только партии со сроком не позже сегодня + N (включая просроченные);
        // q (товар, партия), page, pageSize. Без page — прежний массив до 2000 строк. expiry: expired | expiring | ok | none.
        api.MapGet("/stock/lots", async (long warehouseId, long? productId, int? expiringDays, string? q, int? page, int? pageSize, HttpContext ctx, CashDb db) =>
        {
            if (!await VisibleWarehouses(db, await Branches(ctx, db)).AnyAsync(w => w.Id == warehouseId, ctx.RequestAborted)) return Results.NotFound();
            var term = ListQuery.Search(q);
            if (expiringDays is < 0 or > 3650) throw new BusinessException("Горизонт сроков годности: от 0 до 3650 дней.", 400);
            var today = Local.Today;
            var query = db.Set<StockBalance>().AsNoTracking().Where(b => b.WarehouseId == warehouseId && b.OnHand > 0);
            if (productId.HasValue) query = query.Where(b => b.ProductId == productId);
            if (expiringDays is { } days) { var until = today.AddDays(days); query = query.Where(b => b.Lot.ExpiryDate != null && b.Lot.ExpiryDate <= until); }
            if (term is not null) { var t = term.ToUpper(); query = query.Where(b => EF.Functions.Collate(b.Product.Name, "und-x-icu").ToUpper().Contains(t) || EF.Functions.Collate(b.Lot.LotNumber, "und-x-icu").ToUpper().Contains(t)); }
            var rows = query.OrderBy(b => b.ProductId).ThenBy(b => b.Lot.ExpiryDate).ThenBy(b => b.Id).Select(b => new
            {
                balanceId = b.Id, b.ProductId, product = b.Product.Name, b.LotId, b.Lot.LotNumber, b.Lot.ExpiryDate, b.LocationId, location = b.Location.Code, zone = b.Location.Zone.Code,
                b.State, b.OnHand, b.Reserved, available = b.OnHand - b.Reserved,
            });
            return await ListResult(rows, page, pageSize, 2000, ctx.RequestAborted, b => new
            {
                b.balanceId, b.ProductId, b.product, b.LotId, b.LotNumber, b.ExpiryDate, b.LocationId, b.location, b.zone, b.State, b.OnHand, b.Reserved, b.available,
                expiry = ExpiryRules.Status(b.ExpiryDate, today, ExpiryRules.WarningDays),
            });
        }).RequireAuthorization(p => p.RequireRole(StockReaders.Split(',')));

        // V11 (F-019): журнал активных резервов по видимым складам — что, под какой заказ и из какой партии (FEFO) отложено.
        // Торговый представитель видит только резервы своих заказов. q (заказ, клиент, товар, партия), page, pageSize.
        api.MapGet("/stock/reservations", async (long? warehouseId, long? productId, string? q, HttpContext ctx, CashDb db, int page = 1, int pageSize = 50) =>
        {
            var term = ListQuery.Search(q);
            var warehouses = VisibleWarehouses(db, await Branches(ctx, db)).Select(w => w.Id);
            var query = db.StockReservations.AsNoTracking().Where(r => r.Status == "active" && warehouses.Contains(r.StockBalance.WarehouseId)
                && (warehouseId == null || r.StockBalance.WarehouseId == warehouseId) && (productId == null || r.StockBalance.ProductId == productId));
            if (OwnOrdersOnly(ctx) is { } rep) query = query.Where(r => r.SalesOrderLine.SalesOrder.RepresentativeId == rep || r.SalesOrderLine.SalesOrder.CreatedBy == rep);
            if (term is not null)
            {
                var t = term.ToUpper();
                query = query.Where(r => EF.Functions.Collate(r.SalesOrderLine.SalesOrder.Number, "und-x-icu").ToUpper().Contains(t) || EF.Functions.Collate(r.SalesOrderLine.SalesOrder.Customer.Name, "und-x-icu").ToUpper().Contains(t)
                    || EF.Functions.Collate(r.StockBalance.Product.Name, "und-x-icu").ToUpper().Contains(t) || EF.Functions.Collate(r.StockBalance.Lot.LotNumber, "und-x-icu").ToUpper().Contains(t));
            }
            (page, pageSize) = ListQuery.Normalize(page, pageSize);
            var total = await query.CountAsync(ctx.RequestAborted);
            var items = await query.OrderBy(r => r.StockBalance.Lot.ExpiryDate == null).ThenBy(r => r.StockBalance.Lot.ExpiryDate).ThenBy(r => r.Id)
                .Skip((page - 1) * pageSize).Take(pageSize).Select(r => new
                {
                    r.Id, r.SalesOrderLine.SalesOrderId, order = r.SalesOrderLine.SalesOrder.Number, customer = r.SalesOrderLine.SalesOrder.Customer.Name,
                    r.StockBalance.WarehouseId, r.StockBalance.ProductId, product = r.StockBalance.Product.Name, lot = r.StockBalance.Lot.LotNumber, r.StockBalance.Lot.ExpiryDate,
                    location = r.StockBalance.Location.Zone.Code + " / " + r.StockBalance.Location.Code, remaining = r.Quantity - r.ConsumedQuantity, r.CreatedAt,
                }).ToListAsync(ctx.RequestAborted);
            return Results.Ok(new { page, pageSize, total, items });
        }).RequireAuthorization(p => p.RequireRole(StockReaders.Split(',')));

        // V11 (F-019, F-022): сигналы кладовщика по видимым складам — просроченные и истекающие партии с остатком,
        // черновики и перемещения в пути. Числа считаются из остатков и документов, без оценок.
        api.MapGet("/stock/alerts", async (HttpContext ctx, CashDb db) =>
        {
            var ct = ctx.RequestAborted;
            var today = Local.Today;
            var until = today.AddDays(ExpiryRules.WarningDays);
            var warehouses = VisibleWarehouses(db, await Branches(ctx, db)).Select(w => w.Id);
            var lots = db.Set<StockBalance>().AsNoTracking().Where(b => warehouses.Contains(b.WarehouseId) && b.OnHand > 0 && b.Lot.ExpiryDate != null);
            var documents = db.Set<StockDocument>().AsNoTracking().Where(d => warehouses.Contains(d.WarehouseId) || d.TargetWarehouseId != null && warehouses.Contains(d.TargetWarehouseId.Value));
            return Results.Ok(new
            {
                warningDays = ExpiryRules.WarningDays,
                expiredLots = await lots.CountAsync(b => b.Lot.ExpiryDate < today, ct),
                expiringLots = await lots.CountAsync(b => b.Lot.ExpiryDate >= today && b.Lot.ExpiryDate <= until, ct),
                draftDocuments = await documents.CountAsync(d => d.Status == "draft", ct),
                inTransitDocuments = await documents.CountAsync(d => d.Status == "in_transit", ct),
                activeReservations = await db.StockReservations.CountAsync(r => r.Status == "active" && warehouses.Contains(r.StockBalance.WarehouseId), ct),
            });
        }).RequireAuthorization(p => p.RequireRole(StockReaders.Split(',')));
        api.MapGet("/stock/movements", async (long? warehouseId, long? productId, string? documentType, long? documentId, int? page, int? pageSize, HttpContext ctx, CashDb db) =>
        {
            var warehouses = VisibleWarehouses(db, await Branches(ctx, db)).Select(w => w.Id);
            var query = db.Set<StockMovement>().AsNoTracking().Where(m => warehouses.Contains(m.WarehouseId));
            if (warehouseId.HasValue) query = query.Where(m => m.WarehouseId == warehouseId);
            if (productId.HasValue) query = query.Where(m => m.ProductId == productId);
            if (!string.IsNullOrEmpty(documentType)) query = query.Where(m => m.DocumentType == documentType);
            if (documentId.HasValue) query = query.Where(m => m.DocumentId == documentId);
            var pageNumber = Math.Max(1, page ?? 1); var size = Math.Clamp(pageSize ?? 50, 1, 200);
            var total = await query.CountAsync(ctx.RequestAborted);
            var items = await query.OrderByDescending(m => m.Id).Skip((pageNumber - 1) * size).Take(size)
                .Select(m => new { m.Id, m.WarehouseId, m.LocationId, m.ProductId, m.LotId, m.State, m.Quantity, m.DocumentType, m.DocumentId, m.DocumentNumber, m.Reason, m.CreatedAt }).ToListAsync(ctx.RequestAborted);
            return Results.Ok(new { page = pageNumber, pageSize = size, total, items });
        }).RequireAuthorization(p => p.RequireRole(StockReaders.Split(',')));
        // Сверка: остаток каждой строки должен равняться сумме движений журнала по тому же ключу.
        api.MapGet("/stock/reconciliation", async (HttpContext ctx, CashDb db) =>
        {
            var warehouses = VisibleWarehouses(db, await Branches(ctx, db)).Select(w => w.Id);
            var journal = await db.Set<StockMovement>().AsNoTracking().Where(m => warehouses.Contains(m.WarehouseId))
                .GroupBy(m => new { m.LocationId, m.LotId, m.State }).Select(g => new { g.Key.LocationId, g.Key.LotId, g.Key.State, quantity = g.Sum(m => m.Quantity) }).ToListAsync(ctx.RequestAborted);
            var balances = await db.Set<StockBalance>().AsNoTracking().Where(b => warehouses.Contains(b.WarehouseId))
                .Select(b => new { b.Id, b.LocationId, b.LotId, b.State, b.OnHand, b.ProductId }).ToListAsync(ctx.RequestAborted);
            var differences = balances.Select(b => new { b.Id, b.ProductId, b.LocationId, b.LotId, b.State, balance = b.OnHand, journal = journal.Where(j => j.LocationId == b.LocationId && j.LotId == b.LotId && j.State == b.State).Sum(j => j.quantity) })
                .Where(x => x.balance != x.journal).ToList();
            var orphan = journal.Where(j => j.quantity != 0 && !balances.Any(b => b.LocationId == j.LocationId && b.LotId == j.LotId && b.State == j.State)).ToList();
            return Results.Ok(new { checkedBalances = balances.Count, consistent = differences.Count == 0 && orphan.Count == 0, differences, orphan });
        }).RequireAuthorization(p => p.RequireRole(StockReaders.Split(',')));

        // V11 (F-020): q (номер, основание), from, to, sort (id_desc | date_desc | date_asc), page, pageSize; без page — прежний массив до 500 строк.
        api.MapGet("/stock-documents", async (string? kind, string? status, long? warehouseId, DateOnly? from, DateOnly? to, string? q, string? sort, int? page, int? pageSize, HttpContext ctx, CashDb db) =>
        {
            var term = ListQuery.Search(q);
            var order = ListQuery.Sort(sort, "id_desc", "id_desc", "date_desc", "date_asc");
            var branches = await Branches(ctx, db);
            var warehouses = VisibleWarehouses(db, branches).Select(w => w.Id);
            var query = db.Set<StockDocument>().AsNoTracking().Where(d => warehouses.Contains(d.WarehouseId) || d.TargetWarehouseId != null && warehouses.Contains(d.TargetWarehouseId.Value));
            if (!string.IsNullOrEmpty(kind)) query = query.Where(d => d.Kind == kind);
            if (!string.IsNullOrEmpty(status)) query = query.Where(d => d.Status == status);
            if (warehouseId.HasValue) query = query.Where(d => d.WarehouseId == warehouseId || d.TargetWarehouseId == warehouseId);
            if (from.HasValue) query = query.Where(d => d.Date >= from);
            if (to.HasValue) query = query.Where(d => d.Date <= to);
            if (term is not null) { var t = term.ToUpper(); query = query.Where(d => EF.Functions.Collate(d.Number, "und-x-icu").ToUpper().Contains(t) || EF.Functions.Collate(d.Reason!, "und-x-icu").ToUpper().Contains(t)); }
            query = order switch
            {
                "date_desc" => query.OrderByDescending(d => d.Date).ThenByDescending(d => d.Id),
                "date_asc" => query.OrderBy(d => d.Date).ThenBy(d => d.Id),
                _ => query.OrderByDescending(d => d.Id),
            };
            return await ListResult(query.Select(d => new { d.Id, d.Number, d.Kind, d.WarehouseId, d.TargetWarehouseId, d.Date, d.Status, d.Reason, d.CorrectsDocumentId, lines = d.Lines.Count }),
                page, pageSize, 500, ctx.RequestAborted);
        }).RequireAuthorization(p => p.RequireRole(StockDocumentReaders.Split(',')));
        api.MapGet("/stock-documents/{id:long}", async (long id, HttpContext ctx, CashDb db) =>
        {
            var warehouses = VisibleWarehouses(db, await Branches(ctx, db)).Select(w => w.Id);
            var document = await db.Set<StockDocument>().AsNoTracking().Include(d => d.Lines)
                .SingleOrDefaultAsync(d => d.Id == id && (warehouses.Contains(d.WarehouseId) || d.TargetWarehouseId != null && warehouses.Contains(d.TargetWarehouseId.Value)), ctx.RequestAborted);
            return document is null ? Results.NotFound() : Results.Ok(StockDocumentService.View(document));
        }).RequireAuthorization(p => p.RequireRole(StockDocumentReaders.Split(',')));
        api.MapPost("/stock-documents", async (StockDocumentInput x, StockDocumentService service, HttpContext ctx, CashDb db) =>
        {
            var (document, created) = await service.Create(x, ctx.UserId(), await Branches(ctx, db), Local.Today, ctx.RequestAborted);
            return created ? Results.Created($"/api/distribution/stock-documents/{document.Id}", StockDocumentService.View(document)) : Results.Ok(StockDocumentService.View(document));
        }).RequireAuthorization(p => p.RequireRole(StockWriters.Split(',')));
        api.MapPost("/stock-documents/{id:long}/post", async (long id, StockDocumentService service, HttpContext ctx, CashDb db) =>
            Results.Ok(StockDocumentService.View(await service.Post(id, ctx.UserId(), await Branches(ctx, db), ctx.RequestAborted))))
            .RequireAuthorization(p => p.RequireRole(StockWriters.Split(',')));
        api.MapPost("/stock-documents/{id:long}/receive", async (long id, StockDocumentService service, HttpContext ctx, CashDb db) =>
            Results.Ok(StockDocumentService.View(await service.Receive(id, ctx.UserId(), await Branches(ctx, db), ctx.RequestAborted))))
            .RequireAuthorization(p => p.RequireRole(StockWriters.Split(',')));
        api.MapPost("/stock-documents/{id:long}/reverse", async (long id, CancelInput x, StockDocumentService service, HttpContext ctx, CashDb db) =>
            Results.Ok(StockDocumentService.View(await service.Reverse(id, Reason(x), ctx.UserId(), await Branches(ctx, db), ctx.RequestAborted))))
            .RequireAuthorization(p => p.RequireRole(StockWriters.Split(',')));
        api.MapPost("/stock-documents/{id:long}/cancel", async (long id, CancelInput x, StockDocumentService service, HttpContext ctx, CashDb db) =>
        {
            await service.Cancel(id, Reason(x), ctx.UserId(), await Branches(ctx, db), ctx.RequestAborted);
            return Results.NoContent();
        }).RequireAuthorization(p => p.RequireRole(StockWriters.Split(',')));
    }

    internal static string Reason(CancelInput x) => x.Reason?.Trim() is { Length: >= 3 and <= 500 } reason && !reason.Contains('\0')
        ? reason : throw new BusinessException("Укажите причину (от 3 до 500 символов).", 400);
}
