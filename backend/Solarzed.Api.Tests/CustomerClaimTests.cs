using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Primitives;
using Solarzed.Api.Application;
using Solarzed.Api.Controllers;
using Solarzed.Api.Domain;
using Solarzed.Api.Infrastructure;

namespace Solarzed.Api.Tests;

/// <summary>A customer opens a warranty claim only after verifying, by SMS code, the mobile the warranty is registered to.</summary>
public class CustomerClaimTests
{
    sealed class FakeAuth(int? userId) : IAuthenticationService
    {
        public Task<AuthenticateResult> AuthenticateAsync(HttpContext context, string? scheme) => Task.FromResult(userId is { } id
            ? AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(new ClaimsIdentity([new Claim("sub", id.ToString())], "test")), PortalAuth.Scheme))
            : AuthenticateResult.NoResult());
        public Task ChallengeAsync(HttpContext context, string? scheme, AuthenticationProperties? properties) => Task.CompletedTask;
        public Task ForbidAsync(HttpContext context, string? scheme, AuthenticationProperties? properties) => Task.CompletedTask;
        public Task SignInAsync(HttpContext context, string? scheme, ClaimsPrincipal principal, AuthenticationProperties? properties) => Task.CompletedTask;
        public Task SignOutAsync(HttpContext context, string? scheme, AuthenticationProperties? properties) => Task.CompletedTask;
    }

    static async Task<AppDbContext> Seed()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.WarrantyRegistrations.Add(new WarrantyRegistration
        {
            Code = "SZ-OWNED", Type = WarrantyType.Tint, Vin = "1HGCM82633A004352", Owner = "Owner", Phone = "+989120000000", Plate = "12A345",
            Make = "Make", Model = "Model", FilmSerial = "S", InvoiceNumber = "I", Installed = new DateOnly(2026, 1, 1),
            SellerName = "Seller", SellerPhone = "+989120000001", Installer = "Installer", Status = WarrantyStatus.Active,
        });
        db.PortalUsers.Add(new PortalUser { Id = 1, Phone = "+989120000000" });
        db.PortalUsers.Add(new PortalUser { Id = 2, Phone = "+989129999999" });
        await db.SaveChangesAsync();
        return db;
    }

    static WarrantyController Api(AppDbContext db, int? userId)
    {
        var http = new DefaultHttpContext { RequestServices = new ServiceCollection().AddSingleton<IAuthenticationService>(new FakeAuth(userId)).BuildServiceProvider() };
        var files = new FormFileCollection();
        var jpeg = new byte[] { 0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3, 4, 5, 6, 7, 8 };
        files.Add(new FormFile(new MemoryStream(jpeg), 0, jpeg.Length, "photo", "p.jpg"));
        http.Request.ContentType = "multipart/form-data; boundary=x";
        http.Features.Set<IFormFeature>(new FormFeature(new FormCollection(new Dictionary<string, StringValues>
        {
            ["ref"] = Confidential.Ref("SZ-OWNED", null),
            ["description"] = "Bubbles appeared on the rear window.",
        }, files)));
        return new WarrantyController(db) { ControllerContext = new() { HttpContext = http } };
    }

    [Fact]
    public async Task RefusesClaimWithoutSmsVerifiedSignIn()
    {
        using var db = await Seed();
        var result = Assert.IsType<ObjectResult>(await Api(db, null).OpenClaim(default));
        Assert.Equal(401, result.StatusCode);
        Assert.Empty(db.WarrantyClaims);
    }

    [Fact]
    public async Task RefusesClaimFromAnotherMobile()
    {
        using var db = await Seed();
        var result = Assert.IsType<ObjectResult>(await Api(db, 2).OpenClaim(default));
        Assert.Equal(403, result.StatusCode);
        Assert.Empty(db.WarrantyClaims);
    }

    [Fact]
    public async Task OwnerSignedInWithWarrantyMobileOpensClaim()
    {
        using var db = await Seed();
        Assert.IsType<OkObjectResult>(await Api(db, 1).OpenClaim(default));
        var claim = await db.WarrantyClaims.SingleAsync();
        Assert.Equal("+989120000000", claim.ContactPhone);
        Assert.Equal(ClaimChannel.Website, claim.Channel);
        Assert.Single(db.ClaimPhotos);
    }

    [Fact]
    public async Task OwnerSeesDecisionsOnlyForTheWarrantyAsked()
    {
        using var db = await Seed();
        db.WarrantyRegistrations.Add(new WarrantyRegistration
        {
            Code = "SZ-OTHER", Type = WarrantyType.Tint, Vin = "1HGCM82633A004353", Owner = "Owner", Phone = "+989120000000", Plate = "12B345",
            Make = "Make", Model = "Model", FilmSerial = "S2", InvoiceNumber = "I2", Installed = new DateOnly(2026, 1, 1),
            SellerName = "Seller", SellerPhone = "+989120000001", Installer = "Installer", Status = WarrantyStatus.Active,
        });
        db.WarrantyClaims.Add(new WarrantyClaim { Id = "C-1", WarrantyCode = "SZ-OWNED", Description = "Bubbles", Decision = ClaimDecision.Rejected, DecisionNote = "Scratched by the owner", Stage = ClaimStage.Closed });
        db.WarrantyClaims.Add(new WarrantyClaim { Id = "C-2", WarrantyCode = "SZ-OTHER", Description = "Peeling" });
        await db.SaveChangesAsync();
        var portal = new PortalController(new PortalService(db, null!), null!, null!, db, null!)
        {
            ControllerContext = new() { HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity([new Claim("sub", "1")], "test")) } },
        };

        static string[] Ids(IActionResult r) => JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(r).Value)
            .GetProperty("claims").EnumerateArray().Select(c => c.GetProperty("Id").GetString()!).ToArray();
        Assert.Equal(["C-1"], Ids(await portal.MyClaims(Confidential.Ref("SZ-OWNED", null))));
        Assert.Equal(2, Ids(await portal.MyClaims()).Length);
        Assert.Empty(Ids(await portal.MyClaims("not-a-ref")));
    }
}
