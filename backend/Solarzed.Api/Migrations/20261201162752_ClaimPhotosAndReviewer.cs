using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Solarzed.Api.Migrations
{
    /// <summary>
    /// Who approved each warranty (shown in the admin warranty list and the roll history), the mobile a customer leaves
    /// on a claim, and the photos customers attach to claims from the warranty inquiry page.
    /// </summary>
    public partial class ClaimPhotosAndReviewer : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ReviewedBy",
                table: "WarrantyRegistrations",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ContactPhone",
                table: "WarrantyClaims",
                type: "nvarchar(30)",
                maxLength: 30,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "ClaimPhotos",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    ClaimId = table.Column<string>(type: "nvarchar(24)", maxLength: 24, nullable: false),
                    ContentType = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    Data = table.Column<byte[]>(type: "varbinary(max)", nullable: false),
                    SizeBytes = table.Column<int>(type: "int", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ClaimPhotos", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ClaimPhotos_WarrantyClaims_ClaimId",
                        column: x => x.ClaimId,
                        principalTable: "WarrantyClaims",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ClaimPhotos_ClaimId",
                table: "ClaimPhotos",
                column: "ClaimId");

            // Warranties decided before this column existed: take the reviewer from the change log (the staff member's
            // display name when they have one).
            migrationBuilder.Sql(@"
UPDATE w SET ReviewedBy = LEFT(COALESCE(NULLIF(u.DisplayName, ''), a.Actor), 100)
FROM WarrantyRegistrations w
CROSS APPLY (SELECT TOP 1 x.Actor FROM AuditEntries x
             WHERE x.EntityType = 'warranty' AND x.EntityId = w.Code AND x.Action IN ('photosApproved', 'photosRejected', 'decision')
             ORDER BY x.At DESC) a
LEFT JOIN AdminUsers u ON u.Username = a.Actor
WHERE w.ReviewedBy IS NULL AND w.ReviewedAt IS NOT NULL;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ClaimPhotos");

            migrationBuilder.DropColumn(
                name: "ReviewedBy",
                table: "WarrantyRegistrations");

            migrationBuilder.DropColumn(
                name: "ContactPhone",
                table: "WarrantyClaims");
        }
    }
}
