using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace FaizaDistribution.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class V12IntegrationAcknowledgements : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddUniqueConstraint(
                name: "AK_IntegrationEvents_EventId",
                table: "IntegrationEvents",
                column: "EventId");

            migrationBuilder.CreateTable(
                name: "IntegrationAcknowledgements",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    System = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    EventId = table.Column<Guid>(type: "uuid", nullable: false),
                    Status = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: false),
                    ExternalNumber = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    Error = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true),
                    CreatedBy = table.Column<Guid>(type: "uuid", nullable: false),
                    AcknowledgedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_IntegrationAcknowledgements", x => x.Id);
                    table.CheckConstraint("CK_IntegrationAcknowledgements_State", "(\"Status\" = 'accepted' AND \"ExternalNumber\" IS NOT NULL AND \"Error\" IS NULL) OR (\"Status\" = 'rejected' AND \"Error\" IS NOT NULL AND \"ExternalNumber\" IS NULL)");
                    table.ForeignKey(
                        name: "FK_IntegrationAcknowledgements_IntegrationEvents_EventId",
                        column: x => x.EventId,
                        principalTable: "IntegrationEvents",
                        principalColumn: "EventId",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_IntegrationAcknowledgements_Users_CreatedBy",
                        column: x => x.CreatedBy,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationAcknowledgements_CreatedBy",
                table: "IntegrationAcknowledgements",
                column: "CreatedBy");

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationAcknowledgements_EventId",
                table: "IntegrationAcknowledgements",
                column: "EventId");

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationAcknowledgements_System_EventId",
                table: "IntegrationAcknowledgements",
                columns: new[] { "System", "EventId" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "IntegrationAcknowledgements");

            migrationBuilder.DropUniqueConstraint(
                name: "AK_IntegrationEvents_EventId",
                table: "IntegrationEvents");
        }
    }
}
