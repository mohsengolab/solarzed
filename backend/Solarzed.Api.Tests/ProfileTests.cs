using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Primitives;
using Solarzed.Api.Application;
using Solarzed.Api.Controllers;
using Solarzed.Api.Domain;
using Solarzed.Api.Infrastructure;

public class ProfileTests
{
    sealed class FakeSms : IActivationSmsSender
    {
        public bool Configured { get; set; } = true;
        public Task Send(string phone, string code, string reference, CancellationToken cancellationToken) => Task.CompletedTask;
    }

    static readonly byte[] SampleJpeg = [0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10];
    static readonly byte[] SamplePng = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00];

    static AppDbContext Database() => new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    static PortalController Portal(AppDbContext db, PortalUser me) => new(
        new PortalService(db, new FakeSms()), new BoxTransferService(db),
        new TransferSms(new BoxLabelService(db, new EphemeralDataProtectionProvider(), new FakeSms())),
        db, new ConfigurationBuilder().Build())
    {
        ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext
            {
                User = new ClaimsPrincipal(new ClaimsIdentity([new Claim("sub", me.Id.ToString())], "Test")),
            },
        },
    };

    static void SetPhotoForm(PortalController controller, string kind, byte[] bytes, string fileName = "photo.jpg")
    {
        var http = controller.ControllerContext.HttpContext;
        http.Request.ContentType = "multipart/form-data; boundary=test";
        var file = new FormFile(new MemoryStream(bytes), 0, bytes.Length, "file", fileName);
        http.Request.Form = new FormCollection(
            new Dictionary<string, StringValues> { ["kind"] = kind },
            new FormFileCollection { file });
    }

    static long ReadPhotoId(OkObjectResult ok)
    {
        var json = JsonSerializer.Serialize(ok.Value);
        using var doc = JsonDocument.Parse(json);
        return doc.RootElement.GetProperty("Id").GetInt64();
    }

    static PortalProfileRequest Req(string? company) => new("Ali", "Rezaei", "Iran", "Tehran", null, null, company);

    [Fact]
    public void Company_set_by_admin_can_be_renamed_but_not_cleared()
    {
        var user = new PortalUser { Phone = "+989121111111", ShopName = "Old Shop" };
        PortalService.ApplyProfile(user, Req("  New Shop "));
        Assert.Equal("New Shop", user.ShopName);
        PortalService.ApplyProfile(user, Req(""));
        Assert.Equal("New Shop", user.ShopName);
        PortalService.ApplyProfile(user, Req(null));
        Assert.Equal("New Shop", user.ShopName);
    }

    [Fact]
    public void Company_cannot_be_added_without_admin()
    {
        var user = new PortalUser { Phone = "+989121111111" };
        PortalService.ApplyProfile(user, Req("My Company"));
        Assert.Null(user.ShopName);
    }

    [Fact]
    public void Map_location_is_saved_as_a_valid_pair_or_cleared()
    {
        var user = new PortalUser { Phone = "+989121111111" };
        PortalService.ApplyProfile(user, Req(null) with { Latitude = 35.6891975123, Longitude = 51.3889736 });
        Assert.Equal(35.689198, user.Latitude);
        Assert.Equal(51.388974, user.Longitude);
        PortalService.ApplyProfile(user, Req(null) with { Latitude = 95, Longitude = 51 });
        Assert.Null(user.Latitude);
        Assert.Null(user.Longitude);
        PortalService.ApplyProfile(user, Req(null) with { Latitude = 35.7 });
        Assert.Null(user.Latitude);
    }

    [Fact]
    public void Contact_email_is_saved_lowercased_cleared_or_rejected()
    {
        var user = new PortalUser { Phone = "+989121111111" };
        PortalService.ApplyProfile(user, Req(null) with { ContactEmail = "  Ali@Example.COM " });
        Assert.Equal("ali@example.com", user.ContactEmail);
        Assert.Null(user.Email);
        PortalService.ApplyProfile(user, Req(null) with { ContactEmail = "" });
        Assert.Null(user.ContactEmail);
        Assert.Throws<ActivationError>(() => PortalService.ApplyProfile(user, Req(null) with { ContactEmail = "not-an-email" }));
    }

    [Fact]
    public async Task Avatar_upload_replaces_previous_avatar_and_serves_image()
    {
        using var db = Database();
        var me = new PortalUser { Phone = "+989121111111" };
        db.PortalUsers.Add(me);
        await db.SaveChangesAsync();

        var controller = Portal(db, me);
        SetPhotoForm(controller, "avatar", SampleJpeg, "avatar.jpg");
        var first = Assert.IsType<OkObjectResult>(await controller.AddProfilePhoto(CancellationToken.None));
        var firstId = ReadPhotoId(first);

        var served = Assert.IsType<FileContentResult>(await controller.ProfilePhotoFile(firstId, CancellationToken.None));
        Assert.Equal("image/jpeg", served.ContentType);

        SetPhotoForm(controller, "avatar", SamplePng, "avatar.png");
        var second = Assert.IsType<OkObjectResult>(await controller.AddProfilePhoto(CancellationToken.None));
        var secondId = ReadPhotoId(second);

        var avatars = await db.ProfilePhotos.Where(p => p.UserId == me.Id && p.Kind == "avatar").ToListAsync();
        var only = Assert.Single(avatars);
        Assert.Equal(secondId, only.Id);
        Assert.Equal("image/png", only.ContentType);
        Assert.IsType<NotFoundResult>(await controller.ProfilePhotoFile(firstId, CancellationToken.None));
    }

    [Fact]
    public async Task Shop_photos_allow_up_to_two_and_can_be_deleted()
    {
        using var db = Database();
        var me = new PortalUser { Phone = "+989121111111" };
        db.PortalUsers.Add(me);
        await db.SaveChangesAsync();

        var controller = Portal(db, me);
        SetPhotoForm(controller, "shop", SampleJpeg, "shop1.jpg");
        var first = Assert.IsType<OkObjectResult>(await controller.AddProfilePhoto(CancellationToken.None));
        var firstId = ReadPhotoId(first);

        SetPhotoForm(controller, "shop", SamplePng, "shop2.png");
        Assert.IsType<OkObjectResult>(await controller.AddProfilePhoto(CancellationToken.None));

        SetPhotoForm(controller, "shop", SampleJpeg, "shop3.jpg");
        var third = Assert.IsType<BadRequestObjectResult>(await controller.AddProfilePhoto(CancellationToken.None));
        Assert.Contains("at most 2", JsonSerializer.Serialize(third.Value));

        Assert.IsType<OkObjectResult>(await controller.DeleteProfilePhoto(firstId, CancellationToken.None));

        SetPhotoForm(controller, "shop", SampleJpeg, "shop4.jpg");
        Assert.IsType<OkObjectResult>(await controller.AddProfilePhoto(CancellationToken.None));
        Assert.Equal(2, await db.ProfilePhotos.CountAsync(p => p.UserId == me.Id && p.Kind == "shop"));
    }

    [Fact]
    public async Task Profile_photos_reject_invalid_files_and_unknown_kinds()
    {
        using var db = Database();
        var me = new PortalUser { Phone = "+989121111111" };
        db.PortalUsers.Add(me);
        await db.SaveChangesAsync();

        var controller = Portal(db, me);
        SetPhotoForm(controller, "avatar", [1, 2, 3, 4, 5], "bad.bin");
        Assert.IsType<BadRequestObjectResult>(await controller.AddProfilePhoto(CancellationToken.None));

        SetPhotoForm(controller, "banner", SampleJpeg, "banner.jpg");
        Assert.IsType<BadRequestObjectResult>(await controller.AddProfilePhoto(CancellationToken.None));
    }

    [Fact]
    public async Task Users_cannot_read_or_delete_other_users_profile_photos()
    {
        using var db = Database();
        var alice = new PortalUser { Phone = "+989121111111" };
        var bob = new PortalUser { Phone = "+989122222222" };
        db.PortalUsers.AddRange(alice, bob);
        await db.SaveChangesAsync();

        var aliceController = Portal(db, alice);
        SetPhotoForm(aliceController, "avatar", SampleJpeg, "alice.jpg");
        var uploaded = Assert.IsType<OkObjectResult>(await aliceController.AddProfilePhoto(CancellationToken.None));
        var photoId = ReadPhotoId(uploaded);

        var bobController = Portal(db, bob);
        Assert.IsType<NotFoundResult>(await bobController.ProfilePhotoFile(photoId, CancellationToken.None));
        Assert.IsType<NotFoundObjectResult>(await bobController.DeleteProfilePhoto(photoId, CancellationToken.None));
    }
}
