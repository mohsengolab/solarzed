using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Solarzed.Api.Migrations
{
    /// <inheritdoc />
    public partial class WarrantyMonthsModeAndInstallLimit : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.RenameColumn(
                name: "WarrantyYears",
                table: "Products",
                newName: "WarrantyMonths");

            migrationBuilder.RenameColumn(
                name: "FilmYears",
                table: "BoxLabels",
                newName: "FilmMonths");

            // Periods were stored in years; they are in months from here on.
            migrationBuilder.Sql("UPDATE Products SET WarrantyMonths = WarrantyMonths * 12 WHERE WarrantyMonths IS NOT NULL");
            migrationBuilder.Sql("UPDATE BoxLabels SET FilmMonths = FilmMonths * 12");

            migrationBuilder.AddColumn<int>(
                name: "Rating",
                table: "WarrantyRegistrations",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "MaxInstalls",
                table: "Rolls",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "WarrantyMode",
                table: "Products",
                type: "int",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Rating",
                table: "WarrantyRegistrations");

            migrationBuilder.DropColumn(
                name: "MaxInstalls",
                table: "Rolls");

            migrationBuilder.DropColumn(
                name: "WarrantyMode",
                table: "Products");

            migrationBuilder.Sql("UPDATE Products SET WarrantyMonths = CEILING(WarrantyMonths / 12.0) WHERE WarrantyMonths IS NOT NULL");
            migrationBuilder.Sql("UPDATE BoxLabels SET FilmMonths = CEILING(FilmMonths / 12.0)");

            migrationBuilder.RenameColumn(
                name: "WarrantyMonths",
                table: "Products",
                newName: "WarrantyYears");

            migrationBuilder.RenameColumn(
                name: "FilmMonths",
                table: "BoxLabels",
                newName: "FilmYears");
        }
    }
}
