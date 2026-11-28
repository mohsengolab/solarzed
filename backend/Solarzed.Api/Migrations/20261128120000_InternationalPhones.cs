using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Solarzed.Api.Infrastructure;

#nullable disable

namespace Solarzed.Api.Migrations
{
    /// <summary>
    /// Mobiles are stored in international form for every country: Iranian numbers saved as 0912…, 98912… or 0098912…
    /// become +98912…, like every other country's +&lt;code&gt;&lt;number&gt;.
    /// </summary>
    [DbContext(typeof(AppDbContext))]
    [Migration("20261128120000_InternationalPhones")]
    public partial class InternationalPhones : Migration
    {
        static readonly (string Table, string Column)[] Columns =
        [
            ("PortalUsers", "Phone"), ("WarrantyRegistrations", "Phone"), ("WarrantyRegistrations", "SellerPhone"),
            ("WarrantyRegistrations", "InstallerPhone"), ("BoxLabels", "HolderPhone"), ("BoxTransfers", "FromPhone"),
            ("BoxTransfers", "ToPhone"), ("Tickets", "UserPhone"), ("LoginChallenges", "Phone"), ("ActivationChallenges", "Phone"),
        ];

        const string Nine = "[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]";

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            foreach (var (table, column) in Columns)
            {
                var c = $"[{table}].[{column}]";
                foreach (var (value, pattern) in new[]
                {
                    ($"N'+98' + SUBSTRING({c}, 2, 10)", "09" + Nine),
                    ($"N'+' + {c}", "989" + Nine),
                    ($"N'+' + SUBSTRING({c}, 3, 12)", "00989" + Nine),
                })
                {
                    // One account per mobile: never give a second PortalUsers row a number another row already has.
                    var free = table == "PortalUsers" ? $" AND NOT EXISTS (SELECT 1 FROM [PortalUsers] o WHERE o.[Phone] = {value})" : "";
                    migrationBuilder.Sql($"UPDATE [{table}] SET [{column}] = {value} WHERE {c} LIKE '{pattern}'{free};");
                }
            }
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            foreach (var (table, column) in Columns)
                migrationBuilder.Sql($"UPDATE [{table}] SET [{column}] = N'0' + SUBSTRING([{column}], 4, 10) WHERE [{column}] LIKE '+989{Nine}';");
        }
    }
}
