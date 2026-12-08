using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Solarzed.Api.Application;
using Solarzed.Api.Controllers;
using Solarzed.Api.Domain;
using Solarzed.Api.Infrastructure;

namespace Solarzed.Api.Tests;

public class WarrantyTests
{
    static RegisterRequest Request() => new("tint", "Toyota", "Camry", "Sample Customer",
        "+989121111111", "DEMO123", "JTDBE32K123456789", "UNKNOWN-ROLL", "INV1", "2026-01-15",
        "Sample Seller", "+989123456789", "Sample Shop", ["left-front", "right-front", "rear"], null,
        new() { ["left-front"] = new(80, 50), ["right-front"] = new(85, 55), ["rear"] = new(100, 40) });

    static AppDbContext Database() => new(new DbContextOptionsBuilder<AppDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    static AdminController Admin(AppDbContext db) => new(db, new ConfigurationBuilder().Build());

    [Theory]
    [InlineData("۰۹۱۲۲ ۲۲۲ ۲۲۲", "09122222222")]
    [InlineData("٠٩١٢-٢٢٢٢-٢٢٢", "09122222222")]
    [InlineData("+98 (912) 222-2222", "+989122222222")]
    public void NormalizesPhones(string input, string expected) =>
        Assert.Equal(expected, WarrantyService.NormalizePhone(input));

    [Theory]
    [InlineData("۰۹۱۲۲ ۲۲۲ ۲۲۲", "+989122222222")]
    [InlineData("00989122222222", "+989122222222")]
    [InlineData("+971 50 123 4567", "+971501234567")]
    [InlineData("00971501234567", "+971501234567")]
    [InlineData("971501234567", "+971501234567")]
    public void StoresEveryMobileWithItsCountryCode(string input, string expected) =>
        Assert.Equal(expected, PortalService.CanonicalPhone(input));

    [Fact]
    public void OldLocalSpellingsStillMatchTheInternationalMobile() =>
        Assert.Equal(["+989122222222", "09122222222", "989122222222", "00989122222222"], PortalService.PhoneVariants("+989122222222"));

    [Fact]
    public void ValidatesGlassAndNormalizesRegistration()
    {
        var (error, registration) = WarrantyService.Validate(Request());
        Assert.Null(error);
        Assert.Equal("+989123456789", registration!.SellerPhone);
        Assert.Equal(Request().Windows, JsonSerializer.Deserialize<string[]>(registration.AreasJson));
        Assert.Matches("^SZ-[A-Z0-9]{16}$", registration.Code);
    }

    [Theory]
    [InlineData("SHORT")]
    [InlineData("JTDBE32K12345678O")]
    public void RejectsInvalidVin(string vin) =>
        Assert.NotNull(WarrantyService.Validate(Request() with { Vin = vin }).Error);

    [Fact]
    public void ValidatesTintAndPpfAreas()
    {
        Assert.NotNull(WarrantyService.Validate(Request() with { Windows = ["front-windshield"] }).Error);
        Assert.NotNull(WarrantyService.Validate(Request() with { Type = "ppf", Panels = ["rear"] }).Error);
        var result = WarrantyService.Validate(Request() with { Type = "ppf", Panels = ["hood", "mirrors"] });
        Assert.Null(result.Error);
        Assert.Equal(WarrantyType.Ppf, result.Entity!.Type);
    }

    [Fact]
    public void FilmUsedMustCoverEverySelectedGlass()
    {
        string[] sides = ["left-front", "right-front", "left-rear", "right-rear"];
        Assert.NotNull(WarrantyService.CheckFilmLength(sides, null, null));          // meters are required
        Assert.NotNull(WarrantyService.CheckFilmLength(sides, 2m, null));            // 4 × 80 cm = 3.2 m
        Assert.Null(WarrantyService.CheckFilmLength(sides, 3.2m, null));
        Assert.Null(WarrantyService.CheckFilmLength(["left-front", "right-front"], 1.6m, null)); // two side windows: 1.6 m is enough
        Assert.NotNull(WarrantyService.CheckFilmLength(["left-front", "right-front"], 1.5m, null));
        Assert.NotNull(WarrantyService.CheckFilmLength(["rear"], 0.9m, 50m));       // rear glass takes 1 m
        Assert.Null(WarrantyService.CheckFilmLength(["rear"], 1m, 50m));
        Assert.NotNull(WarrantyService.CheckFilmLength([.. sides, "rear", "windshield"], 3.2m, 100m)); // 6 glasses need 5.2 m
        Assert.Null(WarrantyService.CheckFilmLength([.. sides, "rear", "windshield"], 5.2m, 100m));
        Assert.NotNull(WarrantyService.CheckFilmLength(["windshield"], 5m, 50m));    // the windshield needs a roll 1 m wide
        Assert.Null(WarrantyService.CheckFilmLength(["windshield"], 1m, 100m));
        Assert.Null(WarrantyService.CheckFilmLength(["windshield"], 1m, null));    // width not recorded
    }

    [Fact]
    public void InvoiceNumberIsOptional() =>
        Assert.Null(WarrantyService.Validate(Request() with { InvoiceNumber = "", GlassSizes = null }).Error);

    [Theory]
    [InlineData("2026-02-31")]
    [InlineData("2099-01-01")]
    public void RejectsInvalidOrFutureInstallationDate(string date) =>
        Assert.NotNull(WarrantyService.Validate(Request() with { Installed = date }).Error);

    [Theory]
    [InlineData("2026-01-15", 5, "2031-01-14")]
    [InlineData("2023-03-01", 1, "2024-02-29")]
    [InlineData("2024-02-29", 1, "2025-02-27")]
    public void CoverageEndsOneDayBeforeAnniversary(string installed, int years, string expected) =>
        Assert.Equal(DateOnly.Parse(expected), WarrantyService.AddMonths(DateOnly.Parse(installed), 12 * years));

    [Fact]
    public void ManualRegistrationIsStaffOnlyAndThereIsNoAnonymousRegisterEndpoint()
    {
        var policy = typeof(RegistrationController).GetCustomAttributes(typeof(Microsoft.AspNetCore.Authorization.AuthorizeAttribute), true)
            .Cast<Microsoft.AspNetCore.Authorization.AuthorizeAttribute>().Single().Policy;
        Assert.Equal("StaffPolicy", policy);
        // Within staff, only roles allowed to decide warranties may register one by hand.
        var create = typeof(RegistrationController).GetMethods().Single(m => m.GetCustomAttributes(typeof(Microsoft.AspNetCore.Mvc.HttpPostAttribute), false).Length > 0);
        Assert.Equal(["warranties.edit"], create.GetCustomAttributes(typeof(Solarzed.Api.Application.PermAttribute), false).Cast<Solarzed.Api.Application.PermAttribute>().Single().Keys);
        Assert.Null(typeof(WarrantyController).GetMethod("Register"));
    }

    [Fact]
    public async Task RegistrationPersistsAndRejectsDuplicateSerialInvoice()
    {
        using var db = Database();
        var controller = new RegistrationController(db);
        Assert.IsType<OkObjectResult>(await controller.Register(Request()));
        Assert.IsType<ConflictObjectResult>(await controller.Register(Request()));
        var row = Assert.Single(await db.WarrantyRegistrations.ToListAsync());
        Assert.IsType<OkObjectResult>(await controller.GetByCode(row.Code));
        Assert.IsType<NotFoundResult>(await controller.GetByCode("missing"));
    }

    [Fact]
    public async Task RollsGetRandomIdsAndRegistrationFlagsReflectInventory()
    {
        using var db = Database();
        var request = new CreateRollsRequest("pir", "tint", "LOT-TEST", "SUP-TEST", "pending", 3);
        var rolls = await RollService.CreateRolls(request, db);
        // SZ-{model}-{yyMM}-{7 random digits}-{factory}
        var pattern = $@"\ASZ-PIR-{DateTime.UtcNow:yyMM}-[1-9]\d{{6}}-SUP-TEST\z";
        Assert.All(rolls, r => Assert.Matches(pattern, r.Id));
        Assert.Equal(3, rolls.Select(r => r.Id).Distinct().Count());
        var next = Assert.Single(await RollService.CreateRolls(request with { Quantity = 1 }, db));
        Assert.Matches(pattern, next.Id);   // no Roll No: the model code stands in
        Assert.Equal(new[] { 1, 2, 3 }, rolls.Select(r => r.Number));
        Assert.Equal(4, next.Number);
        var row = WarrantyService.Validate(Request() with { FilmSerial = rolls[0].Id }).Entity!;
        Assert.Equal(new[] { "roll_not_approved", "roll_not_distributed" }, await WarrantyService.AssessFlags(row, db));
        rolls[0].Qc = RollQc.Approved;
        rolls[0].Status = RollStatus.Shipped;
        await db.SaveChangesAsync();
        Assert.Empty(await WarrantyService.AssessFlags(row, db));
        row.Type = WarrantyType.Ppf;
        Assert.Contains("type_mismatch", await WarrantyService.AssessFlags(row, db));
        row.FilmSerial = "UNKNOWN";
        Assert.Contains("roll_unknown", await WarrantyService.AssessFlags(row, db));
    }

    [Theory]
    [InlineData(4)]
    [InlineData(0)]
    [InlineData(-1)]
    [InlineData(1)]
    [InlineData(10000)]
    public async Task InvalidPeriodsDoNotChangeSettings(int film)
    {
        using var db = Database();
        db.CoverageSettings.Add(new CoverageSetting { TintFilmYears = 5, TintInstallYears = 2 });
        await db.SaveChangesAsync();
        Assert.IsType<BadRequestObjectResult>(await Admin(db).SaveSettings(
            new(new(new(film), new(null)), null)));
        Assert.Equal(5, (await db.CoverageSettings.SingleAsync()).TintFilmYears);
    }

    [Theory]
    [InlineData("tint")]
    [InlineData("ppf")]
    public async Task SettingsPersistAndActivationUsesMatchingPeriods(string type)
    {
        using var db = Database();
        var admin = Admin(db);
        Assert.IsType<OkObjectResult>(await admin.SaveSettings(new(new(new(5), new(7)), null)));
        var row = WarrantyService.Validate(Request() with { Type = type, Panels = ["hood"] }).Entity!;
        db.WarrantyRegistrations.Add(row);
        await db.SaveChangesAsync();
        Assert.IsType<OkObjectResult>(await admin.Decision(row.Code, new("active", null)));
        Assert.Equal(DateOnly.Parse(type == "tint" ? "2031-01-14" : "2033-01-14"), row.FilmEnds);
        Assert.Null(row.InstallEnds);   // one warranty only: no installation warranty
        Assert.NotNull(WarrantyService.ToPublic(row).Coverage);
        Assert.IsType<BadRequestObjectResult>(await admin.Decision(row.Code, new("REJECTED", "")));
        Assert.IsType<BadRequestObjectResult>(await admin.Decision(row.Code, new("99", null)));
        Assert.IsType<OkObjectResult>(await admin.Decision(row.Code, new("rejected", "Incorrect serial")));
        Assert.Null(row.FilmEnds);
        Assert.Null(WarrantyService.ToPublic(row).Coverage);
        Assert.IsType<OkObjectResult>(await admin.SaveSettings(new(new(new(null), new(null)), null)));
        await admin.Decision(row.Code, new("active", null));
        Assert.Null(row.FilmEnds);
        Assert.Null(row.InstallEnds);
    }

    [Fact]
    public void PublicRecordMasksIdentityAndHidesInternalFlags()
    {
        var row = WarrantyService.Validate(Request()).Entity!;
        row.FlagsJson = "[\"roll_unknown\"]";
        var publicRecord = WarrantyService.ToPublic(row);
        var json = JsonSerializer.Serialize(publicRecord);
        Assert.DoesNotContain(row.Owner, json);
        Assert.DoesNotContain(row.Phone, json);
        Assert.DoesNotContain(row.SellerPhone, json);
        Assert.DoesNotContain(row.Vin, json);
        Assert.DoesNotContain("roll_unknown", json);
        Assert.Null(publicRecord.Coverage);
    }

    [Fact]
    public void RejectsEmptyDuplicateAreasAndUnknownType()
    {
        Assert.NotNull(WarrantyService.Validate(Request() with { Windows = [] }).Error);
        Assert.NotNull(WarrantyService.Validate(Request() with { Windows = ["rear", "rear"] }).Error);
        Assert.NotNull(WarrantyService.Validate(Request() with { Type = "vinyl" }).Error);
        Assert.Equal("JTDBE32K123456789", WarrantyService.Validate(Request() with { Vin = "jtdbe32k-1234 56789" }).Entity!.Vin);
    }

    [Fact]
    public async Task PublicLookupIsByVinOnlyAndHidesTheWarrantyNumber()
    {
        using var db = Database();
        var row = WarrantyService.Validate(Request()).Entity!;
        db.WarrantyRegistrations.Add(row);
        var card = WarrantyService.Validate(Request() with { Vin = "JTDBE32K123456780", FilmSerial = "CPT30614374", InvoiceNumber = "INV-CARD" }).Entity!;
        card.Code = "4827153";
        db.WarrantyRegistrations.Add(card);
        await db.SaveChangesAsync();
        var controller = new WarrantyController(db);
        // Customers and installers can never look a warranty up by its number.
        foreach (var query in new[] { row.Code, "4827153", "CPT30614374-4827153", "CPT30614374-4827153-ABC" })
            Assert.IsType<BadRequestObjectResult>(await controller.Lookup(query));
        var response = Assert.IsType<OkObjectResult>(await controller.Lookup(row.Vin.ToLowerInvariant()));
        var json = JsonSerializer.Serialize(response.Value);
        using var doc = JsonDocument.Parse(json);
        var record = Assert.Single(doc.RootElement.GetProperty("records").EnumerateArray());
        foreach (var hidden in new[] { "Code", "Ref", "Owner", "Plate", "VinMasked", "InvoiceNumber", "Installer", "SellerName", "FilmSerial" })
            Assert.False(record.TryGetProperty(hidden, out _), hidden);
        Assert.DoesNotContain(row.Plate, json);
        Assert.DoesNotContain(row.Code, json);
    }

    [Fact]
    public async Task VerifiesRollNoWithoutLeakingSupplierOrHolder()
    {
        using var db = Database();
        db.Products.Add(new Product { Code = "SV-70", Name = "SunVision Ceramic 70", Series = "Ceramic", Type = WarrantyType.Tint });
        db.Rolls.Add(new Roll { Id = "SZ-CPT30614374-2611-4827153-ABC", ModelCode = "SV-70", RollNo = "CPT30614374", Batch = "B1", Supplier = "SECRETSUP" });
        db.BoxLabels.Add(new BoxLabel { Id = "CPT30614374", TokenHash = "h", ProtectedToken = "p", RollId = "SZ-CPT30614374-2611-4827153-ABC",
            Product = "SV-70", Type = WarrantyType.Tint, HolderPhone = "+989120000000", Holder = "Secret Shop", ActivatedAt = new DateTime(2026, 11, 3) });
        db.Rolls.Add(new Roll { Id = "SZ-CPT40000001-2611-1111111-ABC", ModelCode = "SV-70", RollNo = "CPT40000001", Batch = "B1", Supplier = "SECRETSUP" });
        db.Rolls.Add(new Roll { Id = "SZ-CPT40000002-2611-2222222-ABC", ModelCode = "SV-70", RollNo = "CPT40000002", Batch = "B1", Supplier = "S", Status = RollStatus.Void });
        await db.SaveChangesAsync();
        var controller = new WarrantyController(db) { ControllerContext = new() { HttpContext = new Microsoft.AspNetCore.Http.DefaultHttpContext() } };

        async Task<JsonElement> Check(string q)
        {
            var ok = Assert.IsType<OkObjectResult>(await controller.Verify(q));
            return JsonDocument.Parse(JsonSerializer.Serialize(ok.Value)).RootElement.Clone();
        }

        foreach (var q in new[] { "CPT30614374", " cpt30614374 ", "CPT30614374-4827153-ABC", "https://x.test/activate#CPT30614374-4827153-ABC", "CPT۳۰۶۱۴۳۷۴" })
        {
            var r = await Check(q);
            Assert.True(r.GetProperty("genuine").GetBoolean(), q);
            Assert.Equal("CPT30614374", r.GetProperty("rollNo").GetString());
            Assert.Equal("SunVision Ceramic 70", r.GetProperty("product").GetString());
            Assert.True(r.GetProperty("activated").GetBoolean());
            var json = r.GetRawText();
            foreach (var secret in new[] { "SECRETSUP", "+989120000000", "Secret Shop", "4827153" }) Assert.DoesNotContain(secret, json);
        }

        var noCard = await Check("CPT40000001");
        Assert.True(noCard.GetProperty("genuine").GetBoolean());
        Assert.False(noCard.GetProperty("activated").GetBoolean());
        Assert.False((await Check("CPT40000002")).GetProperty("genuine").GetBoolean());
        Assert.False((await Check("CPT99999999")).GetProperty("genuine").GetBoolean());
        Assert.IsType<BadRequestObjectResult>(await controller.Verify(""));
        Assert.IsType<BadRequestObjectResult>(await controller.Verify("<script>"));
    }

    [Fact]
    public async Task PublicLookupByMobileIsRefused()
    {
        using var db = Database();
        var row = WarrantyService.Validate(Request()).Entity!;
        db.WarrantyRegistrations.Add(row);
        await db.SaveChangesAsync();
        var controller = new WarrantyController(db);
        Assert.IsType<BadRequestObjectResult>(await controller.Lookup(row.Phone));
    }

    [Fact]
    public async Task AdminLoginRejectsWrongPasswordAndIssuesTokenForCorrectPassword()
    {
        using var db = Database();
        db.AdminUsers.Add(new AdminUser { PasswordHash = BCrypt.Net.BCrypt.HashPassword("test-only-password") });
        await db.SaveChangesAsync();
        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
            { ["Jwt:Key"] = new string('a', 64) }).Build();
        var controller = new AdminController(db, cfg);
        Assert.IsType<UnauthorizedObjectResult>(await controller.Login(new("wrong", "admin")));
        Assert.IsType<UnauthorizedObjectResult>(await controller.Login(new("test-only-password", "unknown-user")));
        Assert.IsType<OkObjectResult>(await controller.Login(new("test-only-password", "admin")));
    }

    [Fact]
    public async Task CartonRoleSignsInWithRoleAndLockedAccountsAreRejected()
    {
        using var db = Database();
        db.AdminUsers.AddRange(
            new AdminUser { Username = "manager", Role = "admin", PasswordHash = BCrypt.Net.BCrypt.HashPassword("manager-password") },
            new AdminUser { Username = "counter-operator", Role = "counter", PasswordHash = BCrypt.Net.BCrypt.HashPassword("operator-password") });
        await db.SaveChangesAsync();
        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
            { ["Jwt:Key"] = new string('a', 64) }).Build();
        var controller = new AdminController(db, cfg);

        var manager = Assert.IsType<OkObjectResult>(await controller.Login(new("manager-password", "manager")));
        var managerValue = JsonSerializer.SerializeToElement(manager.Value);
        Assert.Equal("admin", managerValue.GetProperty("role").GetString());
        var operatorLogin = Assert.IsType<OkObjectResult>(await controller.Login(new("operator-password", "counter-operator")));
        var operatorValue = JsonSerializer.SerializeToElement(operatorLogin.Value);
        Assert.Equal("counter", operatorValue.GetProperty("role").GetString());

        // A locked account cannot sign in even with the right password.
        var user = await db.AdminUsers.SingleAsync(u => u.Username == "counter-operator");
        user.Active = false;
        await db.SaveChangesAsync();
        Assert.IsType<UnauthorizedObjectResult>(await controller.Login(new("operator-password", "counter-operator")));
    }

    [Theory]
    [InlineData(6)]
    [InlineData(10)]
    [InlineData(29)]
    public void WarrantyCodeLengthFollowsSettings(int length)
    {
        var setting = new CoverageSetting { WarrantyCodeLength = length };
        var entity = WarrantyService.Validate(Request(), setting.WarrantyCodeLength).Entity!;
        Assert.Equal(3 + length, entity.Code.Length);
        Assert.Matches($"^SZ-[A-Z0-9]{{{length}}}$", entity.Code);
    }
}
