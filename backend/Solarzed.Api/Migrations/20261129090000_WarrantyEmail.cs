using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Solarzed.Api.Infrastructure;

#nullable disable

namespace Solarzed.Api.Migrations
{
    /// <summary>Installers can add the customer's email to a warranty (optional); the owner inquiry finds it by that email.</summary>
    [DbContext(typeof(AppDbContext))]
    [Migration("20261129090000_WarrantyEmail")]
    public partial class WarrantyEmail : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(name: "Email", table: "WarrantyRegistrations", type: "nvarchar(254)", maxLength: 254, nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "Email", table: "WarrantyRegistrations");
        }
    }
}
