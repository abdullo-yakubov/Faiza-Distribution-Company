using FaizaDistribution.Application;
using Xunit;

// V11 (F-018, F-019, F-020): pure ERP rules — quantities, FEFO/FIFO allocation, document state machine, expiry, list parameters.
public class DistributionRulesTests
{
    static readonly DateOnly Today = new(2026, 12, 9);
    static readonly DateTime Received = new(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);

    [Theory]
    [InlineData("0.001", true)]
    [InlineData("1", true)]
    [InlineData("0", false)]
    [InlineData("-1", false)]
    [InlineData("0.0001", false)]
    public void Quantity_requires_positive_three_decimals(string value, bool valid) =>
        Assert.Equal(valid, Quantity.IsValid(decimal.Parse(value, System.Globalization.CultureInfo.InvariantCulture)));

    [Fact]
    public void ToBase_rejects_inexact_conversion_instead_of_rounding()
    {
        Assert.Equal(24m, Quantity.ToBase(2m, 12m));
        Assert.Throws<BusinessException>(() => Quantity.ToBase(0.001m, 0.5m));
    }

    [Fact]
    public void LineAmount_rounds_half_away_from_zero_after_discount() =>
        Assert.Equal(3.34m, Quantity.LineAmount(1m, 3.335m, 0m));

    [Fact]
    public void Fefo_takes_nearest_expiry_first_then_lots_without_expiry()
    {
        var picks = StockAllocator.Allocate([
            new StockCandidate(1, 11, null, Received, 10),
            new StockCandidate(2, 12, Today.AddDays(60), Received, 5),
            new StockCandidate(3, 13, Today.AddDays(10), Received.AddDays(5), 4),
        ], 12, Today)!;
        Assert.Equal([3L, 2L, 1L], picks.Select(p => p.BalanceId));
        Assert.Equal([4m, 5m, 3m], picks.Select(p => p.Quantity));
    }

    [Fact]
    public void Fefo_skips_expired_lots_but_keeps_lot_expiring_on_ship_date()
    {
        var picks = StockAllocator.Allocate([
            new StockCandidate(1, 11, Today.AddDays(-1), Received, 100),
            new StockCandidate(2, 12, Today, Received, 3),
        ], 3, Today)!;
        Assert.Equal(2L, Assert.Single(picks).BalanceId);
    }

    [Fact]
    public void Fifo_orders_by_receipt_date()
    {
        var picks = StockAllocator.Allocate([
            new StockCandidate(1, 11, Today.AddDays(5), Received.AddDays(3), 5),
            new StockCandidate(2, 12, Today.AddDays(90), Received, 5),
        ], 6, Today, "fifo")!;
        Assert.Equal([2L, 1L], picks.Select(p => p.BalanceId));
    }

    [Fact]
    public void Allocation_is_all_or_nothing_when_stock_is_short() =>
        Assert.Null(StockAllocator.Allocate([new StockCandidate(1, 11, null, Received, 2)], 3, Today));

    [Fact]
    public void Allocation_rejects_invalid_quantity() =>
        Assert.Throws<BusinessException>(() => StockAllocator.Allocate([], 0, Today));

    [Theory]
    [InlineData("sales_order", "draft", "confirmed", true)]
    [InlineData("sales_order", "draft", "reserved", false)]
    [InlineData("sales_order", "confirmed", "reserved", true)]
    [InlineData("sales_order", "reserved", "shipped", true)]
    [InlineData("sales_order", "confirmed", "shipped", false)]
    [InlineData("sales_order", "shipped", "cancelled", false)]
    [InlineData("sales_order", "partially_shipped", "closed", true)]
    [InlineData("sales_order", "cancelled", "confirmed", false)]
    [InlineData("shipment", "posted", "delivered", true)]
    [InlineData("shipment", "posted", "returned", true)]
    [InlineData("shipment", "delivered", "returned", true)]
    [InlineData("shipment", "delivered", "delivered", false)]
    [InlineData("shipment", "returned", "returned", false)]
    [InlineData("purchase_order", "draft", "ordered", true)]
    [InlineData("purchase_order", "ordered", "received", true)]
    [InlineData("purchase_order", "partial", "received", true)]
    [InlineData("purchase_order", "partial", "cancelled", false)]
    [InlineData("purchase_order", "received", "cancelled", false)]
    [InlineData("trip", "planned", "in_progress", false)]
    [InlineData("unknown", "draft", "confirmed", false)]
    public void State_machine_allows_only_listed_transitions(string document, string from, string to, bool allowed) =>
        Assert.Equal(allowed, DocumentStates.CanMove(document, from, to));

    [Fact]
    public void Forbidden_transition_is_conflict_with_russian_state_names()
    {
        var error = Assert.Throws<BusinessException>(() => DocumentStates.Require("sales_order", "draft", "reserved"));
        Assert.Equal(409, error.StatusCode);
        Assert.Equal("Переход документа из состояния «черновик» в «зарезервирован» запрещён.", error.Message);
    }

    [Fact]
    public void Next_lists_reachable_states_and_is_empty_for_final_state()
    {
        Assert.Equal(["delivered", "returned"], DocumentStates.Next("shipment", "posted"));
        Assert.Empty(DocumentStates.Next("shipment", "returned"));
    }

    [Fact]
    public void Status_after_shipment_and_receipt()
    {
        Assert.Equal("shipped", DocumentStates.SalesStatusAfterShipment([(5m, 5m), (2m, 2m)]));
        Assert.Equal("partially_shipped", DocumentStates.SalesStatusAfterShipment([(5m, 5m), (2m, 1m)]));
        Assert.Equal("received", DocumentStates.PurchaseStatus([(5m, 4m, 1m)]));
        Assert.Equal("partial", DocumentStates.PurchaseStatus([(5m, 1m, 0m), (3m, 0m, 0m)]));
        Assert.Equal("ordered", DocumentStates.PurchaseStatus([(5m, 0m, 0m)]));
    }

    [Theory]
    [InlineData(null, "none")]
    [InlineData(-1, "expired")]
    [InlineData(0, "expiring")]
    [InlineData(30, "expiring")]
    [InlineData(31, "ok")]
    public void Expiry_status(int? offset, string expected) =>
        Assert.Equal(expected, ExpiryRules.Status(offset is { } d ? Today.AddDays(d) : null, Today));

    [Fact]
    public void List_query_normalizes_page_and_size()
    {
        Assert.False(ListQuery.IsPaged(null, null));
        Assert.True(ListQuery.IsPaged(null, 10));
        Assert.Equal((1, 50), ListQuery.Normalize(null, null));
        Assert.Equal((1, 100), ListQuery.Normalize(-5, 1000));
        Assert.Equal((3, 1), ListQuery.Normalize(3, 0));
    }

    [Fact]
    public void List_query_validates_search_and_sort()
    {
        Assert.Null(ListQuery.Search("   "));
        Assert.Equal("SO-1", ListQuery.Search("  SO-1 "));
        Assert.Throws<BusinessException>(() => ListQuery.Search(new string('x', 101)));
        Assert.Throws<BusinessException>(() => ListQuery.Search("a\0b"));
        Assert.Equal("name_asc", ListQuery.Sort(null, "name_asc", "name_asc", "name_desc"));
        Assert.Equal("name_desc", ListQuery.Sort("name_desc", "name_asc", "name_asc", "name_desc"));
        Assert.Throws<BusinessException>(() => ListQuery.Sort("id; DROP", "name_asc", "name_asc"));
    }

    [Fact]
    public void Trip_rules_block_overload_and_unrefrigerated_cold_chain()
    {
        Assert.True(TripRules.Fits(1000m, 1000m));
        Assert.False(TripRules.Fits(1000m, 1000.001m));
        Assert.False(TripRules.ConditionAllowed(false, ["dry", "chilled"]));
        Assert.True(TripRules.ConditionAllowed(true, ["frozen"]));
    }

    [Theory]
    [InlineData("planned", true)]
    [InlineData("loading", true)]
    [InlineData("in_progress", false)]
    [InlineData("completed", false)]
    [InlineData("cancelled", false)]
    public void Trip_load_changes_only_before_departure(string status, bool editable) =>
        Assert.Equal(editable, TripRules.LoadEditable(status));

    [Fact]
    public void Usable_stock_excludes_expired_and_empty_lots()
    {
        StockCandidate[] lots =
        [
            new(1, 1, Today.AddDays(-1), Received, 5m),   // просрочена
            new(2, 2, Today, Received, 3m),               // годна в день отгрузки
            new(3, 3, null, Received, 2m),                // без срока
            new(4, 4, Today.AddDays(9), Received, 0m),    // пусто
        ];
        Assert.Equal(5m, StockAllocator.Usable(lots, Today));
        Assert.Null(StockAllocator.Allocate(lots, 6m, Today));
        var picks = StockAllocator.Allocate(lots, 5m, Today)!;
        Assert.Equal([2L, 3L], picks.Select(p => p.BalanceId));
    }

    [Fact]
    public void Fifo_and_fefo_differ_when_older_receipt_expires_later()
    {
        StockCandidate[] lots =
        [
            new(1, 1, Today.AddDays(90), Received, 4m),
            new(2, 2, Today.AddDays(10), Received.AddDays(30), 4m),
        ];
        Assert.Equal(2L, StockAllocator.Allocate(lots, 4m, Today)![0].BalanceId);
        Assert.Equal(1L, StockAllocator.Allocate(lots, 4m, Today, "fifo")![0].BalanceId);
    }

    [Theory]
    [InlineData("sales_order", "draft", "reserved", false)]
    [InlineData("sales_order", "confirmed", "shipped", false)]
    [InlineData("sales_order", "reserved", "shipped", true)]
    [InlineData("sales_order", "partially_shipped", "shipped", true)]
    [InlineData("sales_order", "cancelled", "confirmed", false)]
    [InlineData("shipment", "posted", "delivered", true)]
    [InlineData("shipment", "delivered", "delivered", false)]
    [InlineData("shipment", "returned", "returned", false)]
    [InlineData("shipment", "delivered", "returned", true)]
    public void Order_shipment_delivery_return_workflow(string document, string from, string to, bool allowed) =>
        Assert.Equal(allowed, DocumentStates.CanMove(document, from, to));
}
