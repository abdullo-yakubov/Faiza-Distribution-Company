using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace FaizaDistribution.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class V11HrEmployeeRecords : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "EmployeeDocuments",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    FileName = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    ContentType = table.Column<string>(type: "character varying(50)", maxLength: 50, nullable: false),
                    Data = table.Column<byte[]>(type: "bytea", nullable: false),
                    Sha256 = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    UploadedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    UploadedBy = table.Column<Guid>(type: "uuid", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_EmployeeDocuments", x => x.Id);
                    table.CheckConstraint("CK_EmployeeDocuments_Kind", "\"Kind\" IN ('resume')");
                    table.CheckConstraint("CK_EmployeeDocuments_Size", "octet_length(\"Data\") BETWEEN 8 AND 5242880");
                    table.ForeignKey(
                        name: "FK_EmployeeDocuments_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "EmployeeHistory",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    OldValue = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true),
                    NewValue = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true),
                    Note = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    ChangedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    ChangedBy = table.Column<Guid>(type: "uuid", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_EmployeeHistory", x => x.Id);
                    table.CheckConstraint("CK_EmployeeHistory_Kind", "\"Kind\" IN ('position','department','branch','status')");
                    table.ForeignKey(
                        name: "FK_EmployeeHistory_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "EmployeeLeaves",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    StartDate = table.Column<DateOnly>(type: "date", nullable: false),
                    EndDate = table.Column<DateOnly>(type: "date", nullable: false),
                    Note = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    CreatedBy = table.Column<Guid>(type: "uuid", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_EmployeeLeaves", x => x.Id);
                    table.CheckConstraint("CK_EmployeeLeaves_Dates", "\"EndDate\" >= \"StartDate\"");
                    table.CheckConstraint("CK_EmployeeLeaves_Kind", "\"Kind\" IN ('vacation','sick','unpaid')");
                    table.ForeignKey(
                        name: "FK_EmployeeLeaves_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "EmployeeProfiles",
                columns: table => new
                {
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    BirthDate = table.Column<DateOnly>(type: "date", nullable: true),
                    Phone = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: true),
                    Phone2 = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: true),
                    PersonalEmail = table.Column<string>(type: "character varying(254)", maxLength: 254, nullable: true),
                    Address = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true),
                    EmergencyName = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: true),
                    EmergencyPhone = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: true),
                    EmergencyRelation = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: true),
                    PassportProtected = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true),
                    TaxIdProtected = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true),
                    SalaryProtected = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true),
                    Position = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: true),
                    Department = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: true),
                    BranchId = table.Column<long>(type: "bigint", nullable: true),
                    HireDate = table.Column<DateOnly>(type: "date", nullable: true),
                    ContractType = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    EmploymentStatus = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    DismissalDate = table.Column<DateOnly>(type: "date", nullable: true),
                    DismissalReason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    Education = table.Column<string>(type: "character varying(8000)", maxLength: 8000, nullable: false),
                    Experience = table.Column<string>(type: "character varying(8000)", maxLength: 8000, nullable: false),
                    Skills = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: true),
                    UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    UpdatedBy = table.Column<Guid>(type: "uuid", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_EmployeeProfiles", x => x.UserId);
                    table.CheckConstraint("CK_EmployeeProfiles_ContractType", "\"ContractType\" IN ('permanent','fixed_term','part_time','contractor')");
                    table.CheckConstraint("CK_EmployeeProfiles_Status", "\"EmploymentStatus\" IN ('active','on_leave','dismissed')");
                    table.ForeignKey(
                        name: "FK_EmployeeProfiles_Branches_BranchId",
                        column: x => x.BranchId,
                        principalTable: "Branches",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_EmployeeProfiles_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.Sql("CREATE FUNCTION faiza_employee_history_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Employee history is append-only'; END $$; CREATE TRIGGER employee_history_immutable BEFORE UPDATE OR DELETE ON \"EmployeeHistory\" FOR EACH ROW EXECUTE FUNCTION faiza_employee_history_immutable();");

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeDocuments_UserId_Kind_UploadedAt",
                table: "EmployeeDocuments",
                columns: new[] { "UserId", "Kind", "UploadedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeHistory_UserId_ChangedAt",
                table: "EmployeeHistory",
                columns: new[] { "UserId", "ChangedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeLeaves_UserId_StartDate",
                table: "EmployeeLeaves",
                columns: new[] { "UserId", "StartDate" });

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeProfiles_BranchId",
                table: "EmployeeProfiles",
                column: "BranchId");

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeProfiles_EmploymentStatus",
                table: "EmployeeProfiles",
                column: "EmploymentStatus");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DROP TRIGGER employee_history_immutable ON \"EmployeeHistory\"; DROP FUNCTION faiza_employee_history_immutable();");

            migrationBuilder.DropTable(
                name: "EmployeeDocuments");

            migrationBuilder.DropTable(
                name: "EmployeeHistory");

            migrationBuilder.DropTable(
                name: "EmployeeLeaves");

            migrationBuilder.DropTable(
                name: "EmployeeProfiles");
        }
    }
}
