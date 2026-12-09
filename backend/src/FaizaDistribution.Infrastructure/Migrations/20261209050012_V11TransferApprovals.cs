using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace FaizaDistribution.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class V11TransferApprovals : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "DecidedAt",
                table: "Transfers",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "DecidedBy",
                table: "Transfers",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RejectionReason",
                table: "Transfers",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "RequiredApprovals",
                table: "Transfers",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "Status",
                table: "Transfers",
                type: "character varying(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "posted");

            migrationBuilder.AddColumn<decimal>(
                name: "TransferApprovalThreshold",
                table: "Organizations",
                type: "numeric(18,2)",
                precision: 18,
                scale: 2,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "TransferDecisions",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    TransferId = table.Column<long>(type: "bigint", nullable: false),
                    Action = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    ActorId = table.Column<Guid>(type: "uuid", nullable: false),
                    Reason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    Amount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TransferDecisions", x => x.Id);
                    table.CheckConstraint("CK_TransferDecisions_Action", "\"Action\" IN ('submitted','approved','approved_level','rejected')");
                    table.CheckConstraint("CK_TransferDecisions_Reason", "\"Action\" <> 'rejected' OR nullif(btrim(\"Reason\"),'') IS NOT NULL");
                    table.ForeignKey(
                        name: "FK_TransferDecisions_Transfers_TransferId",
                        column: x => x.TransferId,
                        principalTable: "Transfers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_TransferDecisions_Users_ActorId",
                        column: x => x.ActorId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Transfers_DecidedBy",
                table: "Transfers",
                column: "DecidedBy");

            migrationBuilder.CreateIndex(
                name: "IX_Transfers_Pending",
                table: "Transfers",
                column: "Status",
                filter: "\"Status\" = 'pending_approval'");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Transfers_IndependentDecision",
                table: "Transfers",
                sql: "\"DecidedBy\" IS NULL OR \"DecidedBy\" <> \"CreatedBy\"");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Transfers_PendingUnposted",
                table: "Transfers",
                sql: "\"Status\" = 'posted' OR (\"SourceOperationId\" IS NULL AND \"TargetOperationId\" IS NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Transfers_Rejection",
                table: "Transfers",
                sql: "\"Status\" <> 'rejected' OR (nullif(btrim(\"RejectionReason\"),'') IS NOT NULL AND \"DecidedBy\" IS NOT NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Transfers_Status",
                table: "Transfers",
                sql: "\"Status\" IN ('pending_approval','posted','rejected') AND \"RequiredApprovals\" BETWEEN 0 AND 3");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Organizations_TransferApprovalThreshold",
                table: "Organizations",
                sql: "\"TransferApprovalThreshold\" IS NULL OR \"TransferApprovalThreshold\" > 0");

            migrationBuilder.CreateIndex(
                name: "IX_TransferDecisions_ActorId",
                table: "TransferDecisions",
                column: "ActorId");

            migrationBuilder.CreateIndex(
                name: "IX_TransferDecisions_OneApprovalPerActor",
                table: "TransferDecisions",
                columns: new[] { "TransferId", "ActorId" },
                unique: true,
                filter: "\"Action\" IN ('approved','approved_level')");

            migrationBuilder.CreateIndex(
                name: "IX_TransferDecisions_TransferId",
                table: "TransferDecisions",
                column: "TransferId");

            migrationBuilder.AddForeignKey(
                name: "FK_Transfers_Users_DecidedBy",
                table: "Transfers",
                column: "DecidedBy",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Transfers_Users_DecidedBy",
                table: "Transfers");

            migrationBuilder.DropTable(
                name: "TransferDecisions");

            migrationBuilder.DropIndex(
                name: "IX_Transfers_DecidedBy",
                table: "Transfers");

            migrationBuilder.DropIndex(
                name: "IX_Transfers_Pending",
                table: "Transfers");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Transfers_IndependentDecision",
                table: "Transfers");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Transfers_PendingUnposted",
                table: "Transfers");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Transfers_Rejection",
                table: "Transfers");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Transfers_Status",
                table: "Transfers");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Organizations_TransferApprovalThreshold",
                table: "Organizations");

            migrationBuilder.DropColumn(
                name: "DecidedAt",
                table: "Transfers");

            migrationBuilder.DropColumn(
                name: "DecidedBy",
                table: "Transfers");

            migrationBuilder.DropColumn(
                name: "RejectionReason",
                table: "Transfers");

            migrationBuilder.DropColumn(
                name: "RequiredApprovals",
                table: "Transfers");

            migrationBuilder.DropColumn(
                name: "Status",
                table: "Transfers");

            migrationBuilder.DropColumn(
                name: "TransferApprovalThreshold",
                table: "Organizations");
        }
    }
}
