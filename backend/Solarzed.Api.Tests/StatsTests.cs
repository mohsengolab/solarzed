using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Solarzed.Api.Controllers;
using Solarzed.Api.Domain;
using Solarzed.Api.Infrastructure;

namespace Solarzed.Api.Tests;

public class StatsTests
{
    static AppDbContext Database() => new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
    static readonly DateOnly Start = new(2026, 10, 1);
    static readonly DateOnly End = new(2026, 10, 31);
    const string Phone = "+989120000001";
    static DateTime At(int month, int day = 1) => new(2026, month, day, 12, 0, 0, DateTimeKind.Utc);
    static Roll Roll(string id, string model = "1001", int month = 10) => new() { Id = id, RollNo = id, ModelCode = model, Batch = "B-" + model, Supplier = "TST", Type = WarrantyType.Tint, LengthM = 30, ReceivedAt = At(month), Qc = RollQc.Approved };
    static PortalUser Installer(string phone = Phone, string country = "IR", string city = "Tehran") => new() { Phone = phone, Partner = PartnerStatus.Approved, ShopName = "Shop " + phone, Country = country, City = city, CreatedAt = At(1), Latitude = 35.7, Longitude = 51.4 };
    static BoxLabel Label(string roll, string? holder = Phone) => new() { Id = "L-" + roll, RollId = roll, TokenHash = "HASH-" + roll, ProtectedToken = "protected", Product = "1001", HolderPhone = holder, CreatedAt = At(10), RemainingLengthM = 30 };
    static BoxTransfer Transfer(string roll, string batch = "T1", string phone = Phone, int day = 2) => new() { LabelId = "L-" + roll, BatchId = batch, ToPhone = phone, ToHolder = "Shop", Actor = "admin", At = At(10, day) };
    static WarrantyRegistration Warranty(string code, string roll, int month = 10, decimal? meters = 6, string phone = Phone, string country = "IR") => new()
    {
        Code = code, RollId = roll, Installed = new DateOnly(2026, month, 10), CreatedAt = At(month, 10), Type = WarrantyType.Tint,
        Status = WarrantyStatus.Active, Make = "Toyota", Model = "Camry", UsedLengthM = meters, InstallerPhone = phone, Installer = "Shop",
        Country = country, Vin = "VIN-" + code, Owner = "Owner", Phone = "+989130000000", Plate = "TEST",
        FilmSerial = "SERIAL", InvoiceNumber = "INV-" + code, SellerName = "Seller", SellerPhone = Phone,
    };
    static async Task<JsonElement> Get(AppDbContext db, StatsController.StatsFilter? filter = null)
    {
        await db.SaveChangesAsync();
        var result = Assert.IsType<OkObjectResult>(await new StatsController(db).Get(filter ?? new() { From = Start, To = End }, default));
        return JsonSerializer.SerializeToElement(result.Value, new JsonSerializerOptions(JsonSerializerDefaults.Web));
    }

    [Fact]
    public async Task OneRollUsedByFiveVehiclesRemainsOneRollAndFiveWarranties()
    {
        using var db = Database();
        db.Rolls.Add(Roll("R1")); db.PortalUsers.Add(Installer());
        db.BoxLabels.Add(Label("R1")); db.BoxTransfers.Add(Transfer("R1"));
        for (var i = 0; i < 5; i++) db.WarrantyRegistrations.Add(Warranty("W" + i, "R1"));
        var d = await Get(db); var k = d.GetProperty("kpis");
        Assert.Equal(1, k.GetProperty("rollsDelivered").GetInt32());
        Assert.Equal(1, k.GetProperty("rollsUsed").GetInt32());
        Assert.Equal(5, k.GetProperty("installations").GetInt32());
        Assert.Equal(5, k.GetProperty("activeWarranties").GetInt32());
        Assert.Equal(30, k.GetProperty("metersUsed").GetDecimal());
        Assert.Equal(100, k.GetProperty("installationRate").GetDouble());
        Assert.Equal(new[] { 1, 1, 1, 1, 1, 1 }, d.GetProperty("funnel").EnumerateArray().Select(x => x.GetProperty("count").GetInt32()));
    }

    [Fact]
    public async Task RepeatedHandoversCountUniqueRollsAndExcludeActivationEvents()
    {
        using var db = Database();
        db.Rolls.Add(Roll("R1")); db.BoxLabels.Add(Label("R1"));
        db.BoxTransfers.AddRange(Transfer("R1"), Transfer("R1", "T2", day: 3), Transfer("R1", "ACT-TEST", day: 4));
        var d = await Get(db); var k = d.GetProperty("kpis");
        Assert.Equal(1, k.GetProperty("rollsDelivered").GetInt32());
        Assert.Equal(2, k.GetProperty("deliveryOrders").GetInt32());
        Assert.Equal(2, k.GetProperty("transferEvents").GetInt32());
        Assert.Equal(1, k.GetProperty("pendingInstallation").GetInt32());
        Assert.Equal(1, d.GetProperty("monthly")[0].GetProperty("rollsDelivered").GetInt32());
    }

    [Fact]
    public async Task StockUsesAllTimeConsumptionAndExcludesStaffAssignments()
    {
        using var db = Database();
        db.Rolls.AddRange(Roll("USED", month: 8), Roll("NEW"), Roll("STAFF"));
        db.Rolls.Local.Single(r => r.Id == "STAFF").HolderUserId = 1;
        db.PortalUsers.Add(Installer()); // PortalUser.Id = 1 must not be confused with AdminUser.Id = 1.
        db.WarrantyRegistrations.Add(Warranty("OLD", "USED", month: 9));
        var d = await Get(db);
        Assert.Equal(1, d.GetProperty("kpis").GetProperty("rollsInStock").GetInt32());
        Assert.Equal(0, d.GetProperty("kpis").GetProperty("rollsWithPartners").GetInt32());
        Assert.Equal(1, d.GetProperty("inventory").GetProperty("heldByStaff").GetInt32());
        Assert.Equal(1, d.GetProperty("inventory").GetProperty("unknownLengths").GetInt32());
    }

    [Fact]
    public async Task MultipleClaimsForOneInstallationNeverInflateComplaintRate()
    {
        using var db = Database();
        db.Rolls.Add(Roll("R1")); db.PortalUsers.Add(Installer());
        db.WarrantyRegistrations.AddRange(Warranty("W1", "R1"), Warranty("W2", "R1"));
        for (var i = 0; i < 3; i++) db.WarrantyClaims.Add(new() { Id = "C" + i, WarrantyCode = "W1", Description = "Issue", CreatedAt = At(10, 15) });
        var d = await Get(db);
        var irow = d.GetProperty("installers")[0];
        Assert.Equal(3, irow.GetProperty("claims").GetInt32());
        Assert.Equal(50, irow.GetProperty("complaintRate").GetDouble());
        Assert.Equal(50, d.GetProperty("kpis").GetProperty("complaintRate").GetDouble());
    }

    [Fact]
    public async Task CombinedMultiSelectFiltersApplyToInstallationsDeliveriesAndAlerts()
    {
        using var db = Database();
        var other = "+989120000002";
        db.Rolls.AddRange(Roll("IR"), Roll("AE", "1002"));
        db.PortalUsers.AddRange(Installer(), Installer(other, "AE", "Dubai"));
        db.BoxLabels.AddRange(Label("IR"), Label("AE", other));
        db.BoxTransfers.AddRange(Transfer("IR"), Transfer("AE", "T2", other));
        db.WarrantyRegistrations.AddRange(Warranty("WI", "IR"), Warranty("WA", "AE", phone: other, country: "AE"));
        db.WarrantyRegistrations.Local.Single(w => w.Code == "WA").Status = WarrantyStatus.Pending;
        db.WarrantyRegistrations.Local.Single(w => w.Code == "WA").CreatedAt = At(1);
        var d = await Get(db, new() { From = Start, To = End, Country = "IR,AE", City = "Tehran", Model = "1001,1002", Batch = "B-1001", Type = "tint", Make = "Toyota", VehicleModel = "Camry" });
        Assert.Equal(1, d.GetProperty("kpis").GetProperty("installations").GetInt32());
        Assert.Equal(1, d.GetProperty("kpis").GetProperty("rollsDelivered").GetInt32());
        Assert.Single(d.GetProperty("installers").EnumerateArray());
        Assert.DoesNotContain(d.GetProperty("alerts").EnumerateArray(), a => a.GetProperty("kind").GetString() == "pendingReview");
        Assert.Equal("IR", d.GetProperty("byCity")[0].GetProperty("country").GetString());
    }

    [Fact]
    public async Task ComparisonUsesTheSameFiltersAndIncludesInactiveInstallersWithZeroInstalls()
    {
        using var db = Database();
        db.Rolls.Add(Roll("R1", month: 8)); db.PortalUsers.AddRange(Installer(), Installer("+989120000002"));
        db.WarrantyRegistrations.AddRange(Warranty("CURRENT", "R1"), Warranty("PREVIOUS", "R1", month: 9));
        var d = await Get(db, new() { From = Start, To = End, CompareFrom = new DateOnly(2026, 9, 1), CompareTo = new DateOnly(2026, 9, 30), Country = "IR" });
        Assert.Equal(1, d.GetProperty("comparison").GetProperty("kpis").GetProperty("installations").GetInt32());
        Assert.Equal("2026-09-01", d.GetProperty("comparison").GetProperty("from").GetString());
        Assert.Equal(2, d.GetProperty("installers").GetArrayLength());
        Assert.Contains(d.GetProperty("installers").EnumerateArray(), i => i.GetProperty("installations").GetInt32() == 0);
        // Current date must not affect a historical range's 30-day activity.
        Assert.Equal(1, d.GetProperty("kpis").GetProperty("activeInstallers").GetInt32());
    }

    [Fact]
    public async Task FunnelUsesOnlyTheReceivedCohortAndDoesNotInventMissingTransfers()
    {
        using var db = Database();
        db.Rolls.AddRange(Roll("OLD", month: 8), Roll("CURRENT")); db.PortalUsers.Add(Installer());
        db.BoxLabels.AddRange(Label("OLD"), Label("CURRENT"));
        db.WarrantyRegistrations.AddRange(Warranty("W1", "OLD"), Warranty("W2", "CURRENT"));
        var d = await Get(db);
        Assert.Equal(new[] { 1, 1, 0, 0, 0, 0 }, d.GetProperty("funnel").EnumerateArray().Select(x => x.GetProperty("count").GetInt32()));
        Assert.Equal(2, d.GetProperty("kpis").GetProperty("installations").GetInt32());
    }

    [Theory]
    [InlineData("2026-10-31", "2026-10-01")]
    [InlineData("1900-01-01", "2026-10-01")]
    public async Task InvalidRangesAreRejectedInsteadOfSilentlySwapped(string from, string to)
    {
        using var db = Database();
        Assert.IsType<BadRequestObjectResult>(await new StatsController(db).Get(new() { From = DateOnly.Parse(from), To = DateOnly.Parse(to) }, default));
        Assert.IsType<BadRequestObjectResult>(await new StatsController(db).Get(new() { From = Start, To = End, CompareFrom = Start }, default));
    }

    [Fact]
    public async Task CurrentInventoryDoesNotFollowAHistoricalRecipientsCountry()
    {
        using var db = Database();
        db.Rolls.Add(Roll("RETURNED")); db.PortalUsers.Add(Installer());
        db.BoxLabels.Add(Label("RETURNED", holder: null));
        db.BoxTransfers.Add(Transfer("RETURNED")); // It was delivered to IR, but has since returned to central stock.
        var d = await Get(db, new() { From = Start, To = End, Country = "IR" });
        Assert.Equal(1, d.GetProperty("kpis").GetProperty("rollsDelivered").GetInt32());
        Assert.Equal(0, d.GetProperty("kpis").GetProperty("rollsInStock").GetInt32());
        Assert.Equal(0, d.GetProperty("inventory").GetProperty("remainingMeters").GetDecimal());
    }

    [Fact]
    public async Task ConsumedRollsWithoutInstallationHistoryAreNotReportedAsUntouched()
    {
        using var db = Database();
        var roll = Roll("CONSUMED"); roll.Status = RollStatus.Consumed; db.Rolls.Add(roll);
        db.BoxLabels.Add(Label("CONSUMED"));
        var d = await Get(db);
        Assert.Equal(0, d.GetProperty("kpis").GetProperty("rollsWithPartners").GetInt32());
        Assert.Equal(0, d.GetProperty("inventory").GetProperty("remainingMeters").GetDecimal());
    }

    [Fact]
    public async Task FunnelRequiresAnInstallationAfterTheRecordedInstallerDelivery()
    {
        using var db = Database();
        db.Rolls.Add(Roll("R1")); db.PortalUsers.Add(Installer()); db.BoxLabels.Add(Label("R1"));
        db.BoxTransfers.Add(Transfer("R1", day: 20)); db.WarrantyRegistrations.Add(Warranty("W1", "R1"));
        var d = await Get(db);
        Assert.Equal(new[] { 1, 1, 1, 1, 0, 0 }, d.GetProperty("funnel").EnumerateArray().Select(x => x.GetProperty("count").GetInt32()));
        Assert.Equal(0, d.GetProperty("kpis").GetProperty("installationRate").GetDouble());
    }

    [Fact]
    public async Task EmptyDataProducesFiniteZeroMetricsAndEveryMonth()
    {
        using var db = Database();
        var d = await Get(db, new() { From = new DateOnly(2026, 8, 1), To = End });
        Assert.Equal(3, d.GetProperty("monthly").GetArrayLength());
        Assert.Equal(0, d.GetProperty("kpis").GetProperty("installationRate").GetDouble());
        Assert.Equal(0, d.GetProperty("kpis").GetProperty("avgMetersPerVehicle").GetDecimal());
        Assert.Empty(d.GetProperty("installers").EnumerateArray());
        Assert.Empty(d.GetProperty("alerts").EnumerateArray());
    }

    [Fact]
    public async Task RankingUsesTheWeightedPerformanceIndexNotOnlyTheInstallCount()
    {
        using var db = Database();
        var other = "+989120000002";
        db.Rolls.Add(Roll("R1")); db.PortalUsers.AddRange(Installer(), Installer(other));
        for (var i = 0; i < 4; i++) db.WarrantyRegistrations.Add(Warranty("A" + i, "R1"));
        for (var i = 0; i < 5; i++) db.WarrantyRegistrations.Add(Warranty("B" + i, "R1", phone: other));
        // B has one more approval but five registrations sent back by the counter.
        for (var i = 5; i < 10; i++) { var w = Warranty("B" + i, "R1", phone: other); w.Status = WarrantyStatus.Rejected; db.WarrantyRegistrations.Add(w); }
        var d = await Get(db);
        var first = d.GetProperty("installers")[0];
        Assert.Equal(Phone, first.GetProperty("phone").GetString());
        Assert.Equal(JsonValueKind.Null, first.GetProperty("parts").GetProperty("satisfaction").ValueKind);
        Assert.Equal(100, d.GetProperty("installers")[1].GetProperty("parts").GetProperty("volume").GetDouble());
        Assert.Equal(25, d.GetProperty("rules").GetProperty("weights").GetProperty("satisfaction").GetInt32());
    }

    [Fact]
    public async Task AlertsCoverModelDropDistributorDropRejectionsAndDuplicateVins()
    {
        using var db = Database();
        const string distributor = "+989150000009";
        db.PortalUsers.Add(Installer());
        void Deliver(string roll, string model, int month, string to = Phone)
        {
            db.Rolls.Add(Roll(roll, model, 8)); db.BoxLabels.Add(Label(roll, to));
            db.BoxTransfers.Add(new() { LabelId = "L-" + roll, BatchId = "T-" + roll, ToPhone = to, ToHolder = "Holder", Actor = "admin", At = At(month, 5) });
        }
        for (var i = 0; i < 5; i++) Deliver("S" + i, "1001", 9);
        Deliver("O1", "1001", 10);
        for (var i = 0; i < 3; i++) Deliver("D" + i, "1002", 10, distributor);
        for (var i = 0; i < 5; i++) db.WarrantyRegistrations.Add(Warranty("SEP" + i, "S0", month: 9));
        for (var i = 0; i < 5; i++) { var w = Warranty("OCT" + i, "S1"); if (i < 3) w.Status = WarrantyStatus.Rejected; db.WarrantyRegistrations.Add(w); }
        db.WarrantyRegistrations.Local.Single(w => w.Code == "SEP1").Vin = "VIN-SEP0";
        var d = await Get(db, new() { From = new DateOnly(2026, 9, 1), To = new DateOnly(2026, 11, 30) });
        var kinds = d.GetProperty("alerts").EnumerateArray().Select(a => a.GetProperty("kind").GetString()).ToList();
        Assert.Contains("modelDrop", kinds);
        Assert.Contains("withoutWarranty", kinds);
        Assert.Contains("distributorDrop", kinds);
        Assert.Contains("duplicateVin", kinds);
    }

    [Fact]
    public async Task CitiesCarryMapPointsDistributorsAndGrowthAgainstTheComparisonPeriod()
    {
        using var db = Database();
        db.Rolls.Add(Roll("R1", month: 8)); db.PortalUsers.Add(Installer());
        db.WarrantyRegistrations.AddRange(Warranty("C1", "R1"), Warranty("C2", "R1"), Warranty("P1", "R1", month: 9));
        var d = await Get(db, new() { From = Start, To = End, CompareFrom = new DateOnly(2026, 9, 1), CompareTo = new DateOnly(2026, 9, 30) });
        var city = d.GetProperty("byCity")[0];
        Assert.Equal(100, city.GetProperty("growth").GetDouble());
        Assert.Equal(1, city.GetProperty("previousInstallations").GetInt32());
        Assert.Equal(35.7, city.GetProperty("latitude").GetDouble(), 3);
    }
}
