using System.Reflection;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Solarzed.Api.Application;
using Solarzed.Api.Controllers;
using Solarzed.Api.Domain;
using Solarzed.Api.Infrastructure;

namespace Solarzed.Api.Tests;

public class ManagementTests
{
    static AppDbContext Database() => new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
    static ProductRequest Product(string code = "1001") => new(code, "Test film", "tint", "Test series", "Description", false);
    static WarrantyRegistration Registration(string rollId) => new()
    {
        Code = "W-" + rollId, Vin = "VIN" + rollId, Owner = "Owner", Phone = "+989120000000",
        Plate = "12ب345 Iran", Make = "Pride", Model = "131", FilmSerial = "FS", InvoiceNumber = "INV",
        Installed = DateOnly.FromDateTime(DateTime.UtcNow), SellerName = "Shop", SellerPhone = "+989120000000",
        Installer = "Installer", RollId = rollId,
    };

    [Fact]
    public async Task ProductDuplicateCodeIsRejected()
    {
        using var db = Database(); var api = new ManagementController(db);
        Assert.IsType<OkObjectResult>(await api.Create(Product(" 1001 ")));
        Assert.IsType<ConflictObjectResult>(await api.Create(Product()));
        Assert.Single(db.Products);
    }

    [Fact]
    public async Task ProductCodeIsANumberEnteredByTheAdmin()
    {
        using var db = Database(); var api = new ManagementController(db);
        Assert.IsType<BadRequestObjectResult>(await api.Create(Product("") with { Name = "No code" }));
        var saved = (Product)((OkObjectResult)await api.Create(Product(" 1015 ") with { Name = "Solarzed 1015" })).Value!;
        Assert.Equal("1015", saved.Code);
        Assert.IsType<ConflictObjectResult>(await api.Create(Product("1015") with { Name = "Another" }));
    }

    [Fact]
    public async Task ProductsCreatedBeforeNumericCodesCanStillBeRenamed()
    {
        using var db = Database(); var api = new ManagementController(db);
        db.Products.Add(new Product { Code = "PC15", Name = "Old film", Type = WarrantyType.Tint });
        await db.SaveChangesAsync();
        Assert.IsType<OkObjectResult>(await api.Update("PC15", Product("PC15") with { Name = "Old film renamed" }));
        Assert.Equal("Old film renamed", (await db.Products.FindAsync("PC15"))!.Name);
    }

    [Fact]
    public void RenameBodyWithOnlyCodeAndNamePassesModelValidation()
    {
        // The admin rename sends {code, name}; [ApiController] must not reject the missing type with a 400.
        var req = System.Text.Json.JsonSerializer.Deserialize<ProductRequest>("""{"code":"A","name":"New"}""",
            new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web))!;
        var ctx = new NullabilityInfoContext();
        var ctor = typeof(ProductRequest).GetConstructors().Single();
        foreach (var name in new[] { "Code", "Type" })
            Assert.Equal(NullabilityState.Nullable, ctx.Create(ctor.GetParameters().Single(p => p.Name == name)).WriteState);
        Assert.Null(req.Type);
    }

    [Fact]
    public async Task ProductBrandMayRepeatButTheModelIsUnique()
    {
        using var db = Database(); var api = new ManagementController(db);
        Assert.IsType<OkObjectResult>(await api.Create(Product("1")));
        // The name is the brand: several models share it. The model (code) is what must be unique.
        Assert.IsType<OkObjectResult>(await api.Create(Product("2") with { Name = "  TEST FILM " }));
        Assert.IsType<ConflictObjectResult>(await api.Create(Product("1") with { Name = "Other film" }));
        Assert.IsType<OkObjectResult>(await api.Update("2", Product("2") with { Name = "Test film" }));
        Assert.Equal(2, await db.Products.CountAsync());
    }

    [Fact]
    public async Task ProductUpdateChangesEveryFieldButTheModel()
    {
        using var db = Database(); var api = new ManagementController(db);
        await api.Create(Product());
        Assert.IsType<OkObjectResult>(await api.Update("1001", Product() with
        {
            Name = "Renamed film", Type = "ppf", Series = "other series", Description = "changed", Vlt = 35,
        }));
        var product = await db.Products.SingleAsync();
        Assert.Equal("Renamed film", product.Name);
        Assert.Equal(WarrantyType.Ppf, product.Type);
        Assert.Equal("other series", product.Series);
        Assert.Equal("changed", product.Description);
        Assert.Equal(35, product.Vlt);
        // Once rolls of the model exist its type is fixed.
        db.Rolls.Add(new Roll { Id = "TEST-ROLL", ModelCode = "1001", Type = WarrantyType.Ppf, Batch = "B", Supplier = "S" });
        await db.SaveChangesAsync();
        Assert.IsType<ConflictObjectResult>(await api.Update("1001", Product() with { Type = "tint" }));
        // The model itself is immutable: delete it and create a new product instead.
        Assert.IsType<BadRequestObjectResult>(await api.Update("1001", Product("1002") with { Type = "ppf" }));
        Assert.IsType<NotFoundResult>(await api.Update("9999", Product()));
    }

    [Fact]
    public async Task ProductDeleteIsBlockedWhileRollsExistThenFreesTheCode()
    {
        using var db = Database(); var api = new ManagementController(db);
        await api.Create(Product());
        db.Rolls.Add(new Roll { Id = "TEST-ROLL", ModelCode = "1001", Type = WarrantyType.Tint, Batch = "B", Supplier = "S" });
        await db.SaveChangesAsync();

        Assert.IsType<ConflictObjectResult>(await api.Delete("1001"));
        Assert.Single(db.Products);

        db.Rolls.Remove(await db.Rolls.SingleAsync()); await db.SaveChangesAsync();
        Assert.IsType<OkObjectResult>(await api.Delete("1001"));
        Assert.Empty(db.Products);
        // The code is immediately free again for a re-create.
        Assert.IsType<OkObjectResult>(await api.Create(Product()));
    }

    [Fact]
    public async Task RollDeleteRemovesLabelsAndUnlinksRegistrations()
    {
        using var db = Database(); var admin = new AdminController(db, new ConfigurationBuilder().Build());
        db.Rolls.Add(new Roll { Id = "R", ModelCode = "TEST", Type = WarrantyType.Tint, Batch = "B", Supplier = "S" });
        db.WarrantyRegistrations.Add(Registration("R"));
        db.BoxLabels.Add(new BoxLabel { Id = "L1", TokenHash = "h", ProtectedToken = "p", RollId = "R", Product = "TEST", Type = WarrantyType.Tint, FilmMonths = 60 });
        await db.SaveChangesAsync();

        Assert.IsType<OkObjectResult>(await admin.DeleteRoll("R"));
        Assert.Empty(db.Rolls);
        Assert.Empty(db.BoxLabels);
        Assert.Null(db.WarrantyRegistrations.Single().RollId);
        Assert.IsType<NotFoundResult>(await admin.DeleteRoll("R"));
    }

    [Fact]
    public async Task CannotReceiveRollsForArchivedProduct()
    {
        using var db = Database();
        db.Products.Add(new Product { Code = "TEST", Name = "Archived film", Type = WarrantyType.Tint, Archived = true });
        await db.SaveChangesAsync();
        var admin = new AdminController(db, new ConfigurationBuilder().Build());
        Assert.IsType<BadRequestObjectResult>(await admin.ReceiveRolls(new("TEST", "tint", "B", "ABC", "approved", 1, MaxInstalls: 5)));
    }

    [Theory]
    [InlineData("bad/code", "tint")]
    [InlineData("1001", "other")]
    [InlineData("ABCDEFGHIJKLMNOPQRSTUVWXY", "tint")]
    public async Task RejectsInvalidProduct(string code, string type)
    {
        using var db = Database();
        Assert.IsType<BadRequestObjectResult>(await new ManagementController(db).Create(Product(code) with { Type = type }));
        Assert.Empty(db.Products);
    }

    [Fact]
    public async Task InvalidQcAndUnapprovedReleaseDoNotMutateInventory()
    {
        using var db = Database();
        db.Rolls.Add(new Roll { Id = "R", ModelCode = "TEST", Batch = "B", Supplier = "S" }); await db.SaveChangesAsync();
        var admin = new AdminController(db, new ConfigurationBuilder().Build());
        Assert.IsType<BadRequestObjectResult>(await admin.UpdateRoll("R", new("shipped", null, null)));
        Assert.IsType<BadRequestObjectResult>(await admin.UpdateRoll("R", new(null, "999", null)));
        Assert.Equal(RollStatus.InStock, (await db.Rolls.SingleAsync()).Status);
        Assert.IsType<OkObjectResult>(await admin.UpdateRoll("R", new("shipped", "approved", "QC checked")));
    }

    [Fact]
    public async Task RollEditPersistsBatchSupplierAndDimensions()
    {
        using var db = Database();
        db.Rolls.Add(new Roll { Id = "R", ModelCode = "TEST", Batch = "B1", Supplier = "S1" }); await db.SaveChangesAsync();
        var admin = new AdminController(db, new ConfigurationBuilder().Build());
        Assert.IsType<BadRequestObjectResult>(await admin.UpdateRoll("R", new(null, null, null, "new batch", "ABC", 2000, 20000)));
        var roll = await db.Rolls.SingleAsync();
        Assert.Equal("B1", roll.Batch);
        Assert.IsType<OkObjectResult>(await admin.UpdateRoll("R", new(null, null, null, "new batch", "abc", 152, 30)));
        Assert.Equal("new batch", roll.Batch);
        Assert.Equal("ABC", roll.Supplier);
        Assert.Equal(152m, roll.WidthCm);
        Assert.Equal(30m, roll.LengthM);
    }

    [Fact]
    public async Task PasswordChangeRequiresCurrentPasswordAndPersistsHash()
    {
        using var db = Database(); db.AdminUsers.Add(new AdminUser { PasswordHash = BCrypt.Net.BCrypt.HashPassword("old-test-password") }); await db.SaveChangesAsync();
        var api = new AccountController(db);
        Assert.IsType<BadRequestObjectResult>(await api.Password(new("admin", "wrong", "new-test-password")));
        Assert.IsType<OkObjectResult>(await api.Password(new("admin", "old-test-password", "new-test-password")));
        Assert.True(BCrypt.Net.BCrypt.Verify("new-test-password", (await db.AdminUsers.SingleAsync()).PasswordHash));
    }

    [Fact]
    public async Task AdminSeesNoRollIdsOrWarrantyCodesAndMayOnlyMoveRolls()
    {
        using var db = Database();
        db.Rolls.Add(new Roll { Id = "SZ-CPT3001-2611-1234567-ABC", Number = 1, ModelCode = "TEST", Type = WarrantyType.Tint, Batch = "B", Supplier = "ABC",
            Qc = RollQc.Approved, HistoryJson = "[]" });
        db.WarrantyRegistrations.Add(new WarrantyRegistration { Code = "4827153", Owner = "O", Phone = "+989120000000", Make = "M", Model = "X", Vin = "V", Plate = "P",
            FilmSerial = "CPT3001", RollId = "SZ-CPT3001-2611-1234567-ABC", Installer = "I", SellerName = "S", SellerPhone = "+989120000001", InvoiceNumber = "1",
            Installed = new DateOnly(2026, 1, 1), Status = WarrantyStatus.Pending });
        await db.SaveChangesAsync();
        var admin = new AdminController(db, new ConfigurationBuilder().Build())
        {
            ControllerContext = new() { HttpContext = new Microsoft.AspNetCore.Http.DefaultHttpContext {
                User = new System.Security.Claims.ClaimsPrincipal(new System.Security.Claims.ClaimsIdentity(
                    [new System.Security.Claims.Claim(System.Security.Claims.ClaimTypes.Name, "manager"), new System.Security.Claims.Claim(System.Security.Claims.ClaimTypes.Role, "admin")], "test")) } },
        };

        var rolls = System.Text.Json.JsonSerializer.Serialize(((OkObjectResult)await admin.GetRolls(new RollSearch(), default)).Value);
        Assert.DoesNotContain("1234567", rolls);
        var warranties = System.Text.Json.JsonSerializer.Serialize(((OkObjectResult)await admin.Warranties(new WarrantySearch(), default)).Value);
        Assert.DoesNotContain("4827153", warranties);
        Assert.Contains("7153", warranties);   // last four characters only

        // By register number; anything but location and status is ignored.
        Assert.IsType<OkObjectResult>(await admin.UpdateRoll("1", new("shipped", "rejected", null, Batch: "CHANGED")));
        var roll = await db.Rolls.SingleAsync();
        Assert.Equal((RollStatus.Shipped, RollQc.Approved, "B"), (roll.Status, roll.Qc, roll.Batch));
    }

    [Fact]
    public async Task RollsAreReceivedIntoAWarehouseAndCanMoveToAUser()
    {
        using var db = Database();
        var api = new ManagementController(db); var admin = new AdminController(db, new ConfigurationBuilder().Build());
        Assert.IsType<OkObjectResult>(await api.CreateWarehouse(new("Main")));
        Assert.IsType<BadRequestObjectResult>(await api.CreateWarehouse(new(" main ")));   // names are unique
        var main = await db.Warehouses.SingleAsync();
        db.Products.Add(new Product { Code = "TEST", Name = "Film", Type = WarrantyType.Tint });
        db.AdminUsers.Add(new AdminUser { Id = 7, Username = "rep", DisplayName = "Rep", PasswordHash = "x", Role = "admin" });
        await db.SaveChangesAsync();

        Assert.IsType<BadRequestObjectResult>(await admin.ReceiveRolls(new("TEST", "tint", "B", "ABC", "approved", 1, MaxInstalls: 5, WarehouseId: 999)));
        // Every detail is required: no Serial Number is made without a ROLL NO, dimensions and a warehouse.
        Assert.IsType<BadRequestObjectResult>(await admin.ReceiveRolls(new("TEST", "tint", "B", "ABC", "approved", 1, WidthCm: 152, LengthM: 30, MaxInstalls: 5, WarehouseId: main.Id)));
        Assert.IsType<BadRequestObjectResult>(await admin.ReceiveRolls(new("TEST", "tint", "B", "ABC", "approved", 1, MaxInstalls: 5, RollNos: ["CPT2001"], WarehouseId: main.Id)));
        Assert.IsType<BadRequestObjectResult>(await admin.ReceiveRolls(new("TEST", "tint", "B", "ABC", "approved", 1, WidthCm: 152, LengthM: 30, MaxInstalls: 5, RollNos: ["CPT2001"])));
        Assert.IsType<OkObjectResult>(await admin.ReceiveRolls(new("TEST", "tint", "B", "ABC", "approved", 1, WidthCm: 152, LengthM: 30, MaxInstalls: 5, RollNos: ["CPT2001"], WarehouseId: main.Id)));
        var roll = await db.Rolls.SingleAsync();
        Assert.Equal(main.Id, roll.WarehouseId);

        // Handing it to a user keeps the warehouse for when it comes back.
        Assert.IsType<OkObjectResult>(await admin.UpdateRoll(roll.Id, new(null, null, null, Location: "user:7")));
        Assert.Equal((7, main.Id), (roll.HolderUserId!.Value, roll.WarehouseId!.Value));
        Assert.IsType<BadRequestObjectResult>(await admin.UpdateRoll(roll.Id, new(null, null, null, Location: "user:99")));
        Assert.IsType<BadRequestObjectResult>(await admin.UpdateRoll(roll.Id, new(null, null, null, Location: "garage")));
        Assert.IsType<OkObjectResult>(await admin.UpdateRoll(roll.Id, new(null, null, null, Location: $"warehouse:{main.Id}")));
        Assert.Null(roll.HolderUserId);

        // Back in the warehouse it counts as stock there, card or no card.
        Assert.Equal(1, await RollService.InWarehouse(db).CountAsync(r => r.WarehouseId == main.Id));
        // The film model can change to another model of the same type while no warranty was registered from the roll.
        db.Products.Add(new Product { Code = "OTHER", Name = "Film", Type = WarrantyType.Tint });
        db.Products.Add(new Product { Code = "PPF1", Name = "Film", Type = WarrantyType.Ppf });
        await db.SaveChangesAsync();
        Assert.IsType<BadRequestObjectResult>(await admin.UpdateRoll(roll.Id, new(null, null, null, ModelCode: "PPF1")));
        Assert.IsType<OkObjectResult>(await admin.UpdateRoll(roll.Id, new(null, null, null, ModelCode: "other")));
        Assert.Equal("OTHER", roll.ModelCode);

        // A warehouse with rolls cannot be deleted; archive it instead.
        Assert.IsType<ConflictObjectResult>(await api.DeleteWarehouse(main.Id));
    }

    [Fact]
    public async Task MovingARollBetweenWarehousesRecordsTheTransfer()
    {
        using var db = Database();
        db.Warehouses.AddRange(new Warehouse { Id = 1, Name = "Tehran" }, new Warehouse { Id = 2, Name = "Shiraz" });
        db.Rolls.Add(new Roll { Id = "R", Number = 1, ModelCode = "TEST", Batch = "B", Supplier = "ABC", WarehouseId = 1 });
        await db.SaveChangesAsync();
        var admin = new AdminController(db, new ConfigurationBuilder().Build());
        var delivered = new DateTime(2026, 11, 20, 9, 30, 0, DateTimeKind.Utc);

        Assert.IsType<BadRequestObjectResult>(await admin.UpdateRoll("R", new(null, null, null, Location: "warehouse:2", TransferInfo: new string('x', 501))));
        Assert.IsType<OkObjectResult>(await admin.UpdateRoll("R", new(null, null, null, Location: "warehouse:2", TransferInfo: " Truck 12, driver Ali ", DeliveredAt: delivered)));
        var t = await db.RollTransfers.SingleAsync();
        Assert.Equal(("R", "Tehran", "Shiraz", "Truck 12, driver Ali", delivered), (t.RollId, t.From, t.To, t.Info, t.DeliveredAt!.Value));
        Assert.Equal(2, (await db.Rolls.SingleAsync()).WarehouseId);

        // Saving without a location change records no transfer.
        Assert.IsType<OkObjectResult>(await admin.UpdateRoll("R", new(null, null, "note", Location: "warehouse:2", TransferInfo: "ignored")));
        Assert.Equal(1, await db.RollTransfers.CountAsync());
        var list = Assert.IsType<OkObjectResult>(await admin.RollHistory("1", default));
        Assert.Contains("Shiraz", System.Text.Json.JsonSerializer.Serialize(list.Value));
    }

    [Fact]
    public async Task RollHistoryTellsTheWholeJourneyNewestFirst()
    {
        using var db = Database();
        db.Warehouses.Add(new Warehouse { Id = 1, Name = "Tehran" });
        var t0 = new DateTime(2026, 11, 1, 8, 0, 0, DateTimeKind.Utc);
        db.Rolls.Add(new Roll { Id = "R", Number = 1, ModelCode = "TEST", Batch = "B", Supplier = "ABC", WarehouseId = 1, ReceivedAt = t0,
            HistoryJson = """[{"at":"2026-11-02T08:00:00Z","action":"updated","note":"status=instock qc=approved"},{"at":"2026-11-03T08:00:00Z","action":"updated","note":"damaged corner"}]""" });
        db.BoxLabels.Add(new BoxLabel { Id = "CPT1", TokenHash = "h", ProtectedToken = "p", RollId = "R", Product = "TEST", CreatedAt = t0.AddDays(4) });
        db.BoxTransfers.AddRange(
            new BoxTransfer { LabelId = "CPT1", BatchId = "B1", ToHolder = "Rep Ali", ToPhone = "+989120000000", Actor = "admin", At = t0.AddDays(5) },
            new BoxTransfer { LabelId = "CPT1", BatchId = "ACT-1", FromHolder = "Rep Ali", ToHolder = "Shop", Actor = "installer", At = t0.AddDays(6) });
        db.WarrantyRegistrations.Add(new WarrantyRegistration { Code = "W1", Vin = "V", Owner = "O", Phone = "0912", Plate = "P", Make = "Kia", Model = "Rio",
            FilmSerial = "CPT1", InvoiceNumber = "I", SellerName = "Rep Ali", SellerPhone = "+989120000000", Installer = "Shop", InstallerPhone = "+989130000000",
            RollId = "R", Installed = new DateOnly(2026, 11, 7), CreatedAt = t0.AddDays(6) });
        await db.SaveChangesAsync();
        var admin = new AdminController(db, new ConfigurationBuilder().Build());

        var ok = Assert.IsType<OkObjectResult>(await admin.RollHistory("R", default));
        var items = System.Text.Json.JsonSerializer.SerializeToElement(ok.Value).GetProperty("items").EnumerateArray().ToList();
        Assert.Equal(["install", "handover", "card", "note", "received"], items.Select(i => i.GetProperty("Kind").GetString()));
        Assert.Equal("Rep Ali (+989120000000)", items[1].GetProperty("To").GetString());
        Assert.Equal("Tehran", items[4].GetProperty("To").GetString());
        Assert.IsType<NotFoundResult>(await admin.RollHistory("missing", default));
    }

    [Fact]
    public async Task ReceivingRollNosCreatesOneRollPerCartonAndKeepsThemUnique()
    {
        using var db = Database(); var admin = new AdminController(db, new ConfigurationBuilder().Build());
        Assert.IsType<BadRequestObjectResult>(await admin.ReceiveRolls(new("TEST", "tint", "B", "ABC", "approved", 1, MaxInstalls: 5)));   // model not defined yet
        db.Products.Add(new Product { Code = "TEST", Name = "Film", Type = WarrantyType.Tint });
        var wh = new Warehouse { Name = "Main" }; db.Warehouses.Add(wh); await db.SaveChangesAsync();
        Assert.IsType<BadRequestObjectResult>(await admin.ReceiveRolls(new("TEST", "ppf", "B", "ABC", "approved", 1, MaxInstalls: 5)));    // wrong group
        Assert.IsType<OkObjectResult>(await admin.ReceiveRolls(new("TEST", "tint", "B", "ABC", "approved", 1, WidthCm: 152, LengthM: 30, MaxInstalls: 5, RollNos: ["cpt1001", " CPT1002 "], WarehouseId: wh.Id)));
        var rolls = await db.Rolls.OrderBy(r => r.RollNo).ToListAsync();
        Assert.Equal(["CPT1001", "CPT1002"], rolls.Select(r => r.RollNo));
        Assert.All(rolls, r => Assert.StartsWith($"SZ-{r.RollNo}-", r.Id));   // the carton Roll No leads the roll ID
        Assert.Equal([1, 2], rolls.Select(r => r.Number));                    // register numbers start at 1

        Assert.IsType<ConflictObjectResult>(await admin.ReceiveRolls(new("TEST", "tint", "B", "ABC", "approved", 1, MaxInstalls: 5, RollNos: ["CPT1002"])));
        Assert.IsType<BadRequestObjectResult>(await admin.ReceiveRolls(new("TEST", "tint", "B", "ABC", "approved", 1, MaxInstalls: 5, RollNos: ["CPT1003", "CPT1003"])));
        Assert.Equal(2, await db.Rolls.CountAsync());

        // The Roll No can be corrected until a card is issued for the carton.
        var first = rolls[0].Id;
        Assert.IsType<ConflictObjectResult>(await admin.UpdateRoll(first, new(null, null, null, RollNo: "CPT1002")));
        Assert.IsType<OkObjectResult>(await admin.UpdateRoll(first, new(null, null, null, RollNo: "cpt1009")));
        Assert.Equal("CPT1009", (await db.Rolls.FindAsync(first))!.RollNo);
        db.BoxLabels.Add(new BoxLabel { Id = "CPT1009", TokenHash = "h", ProtectedToken = "p", RollId = first, Product = "TEST", Type = WarrantyType.Tint, FilmMonths = 60 });
        await db.SaveChangesAsync();
        Assert.IsType<ConflictObjectResult>(await admin.UpdateRoll(first, new(null, null, null, RollNo: "CPT1010")));
        Assert.IsType<OkObjectResult>(await admin.UpdateRoll(first, new(null, null, null, RollNo: "CPT1009")));   // unchanged is fine
    }
}
