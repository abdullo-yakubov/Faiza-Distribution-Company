using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FaizaDistribution.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class V11PerformanceIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "IX_Shifts_Open",
                table: "Shifts",
                columns: new[] { "CashboxId", "Date" },
                filter: "\"Status\" = 'open'");

            migrationBuilder.CreateIndex(
                name: "IX_Operations_PendingApproval",
                table: "Operations",
                columns: new[] { "CashboxId", "Date" },
                filter: "\"Status\" = 'pending_approval'");

            migrationBuilder.CreateIndex(
                name: "IX_Operations_PostedLedger",
                table: "Operations",
                columns: new[] { "CashboxId", "Date", "PostingSeq" },
                filter: "\"Status\" = 'posted'")
                .Annotation("Npgsql:IndexInclude", new[] { "Id", "Type", "Amount" });

            migrationBuilder.CreateIndex(
                name: "IX_DistSalesOrders_WarehouseId_OrderDate",
                table: "DistSalesOrders",
                columns: new[] { "WarehouseId", "OrderDate" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Shifts_Open",
                table: "Shifts");

            migrationBuilder.DropIndex(
                name: "IX_Operations_PendingApproval",
                table: "Operations");

            migrationBuilder.DropIndex(
                name: "IX_Operations_PostedLedger",
                table: "Operations");

            migrationBuilder.DropIndex(
                name: "IX_DistSalesOrders_WarehouseId_OrderDate",
                table: "DistSalesOrders");
        }
    }
}
