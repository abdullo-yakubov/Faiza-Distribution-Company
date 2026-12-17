using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FaizaDistribution.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class PurchaseOrderFromRequest : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "PurchaseRequestId",
                table: "DistPurchaseOrders",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_DistPurchaseOrders_PurchaseRequestId",
                table: "DistPurchaseOrders",
                column: "PurchaseRequestId",
                unique: true,
                filter: "\"PurchaseRequestId\" IS NOT NULL");

            migrationBuilder.AddForeignKey(
                name: "FK_DistPurchaseOrders_PurchaseRequests_PurchaseRequestId",
                table: "DistPurchaseOrders",
                column: "PurchaseRequestId",
                principalTable: "PurchaseRequests",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_DistPurchaseOrders_PurchaseRequests_PurchaseRequestId",
                table: "DistPurchaseOrders");

            migrationBuilder.DropIndex(
                name: "IX_DistPurchaseOrders_PurchaseRequestId",
                table: "DistPurchaseOrders");

            migrationBuilder.DropColumn(
                name: "PurchaseRequestId",
                table: "DistPurchaseOrders");
        }
    }
}
