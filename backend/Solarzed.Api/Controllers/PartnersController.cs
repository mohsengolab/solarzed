using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Solarzed.Api.Application;
using Solarzed.Api.Domain;
using Solarzed.Api.Infrastructure;

namespace Solarzed.Api.Controllers;

/// <summary>
/// Installer partners (همکاران): public-site accounts that may register warranties for customers. Partners apply from
/// their account or are added here by mobile; managers approve or suspend them and see their work.
/// </summary>
[ApiController, Route("api/admin/partners"), Authorize(Policy = "StaffPolicy")]
public class PartnersController(AppDbContext db) : ControllerBase
{
    static readonly Dictionary<string, PartnerStatus> Statuses = new()
    {
        ["pending"] = PartnerStatus.Pending, ["approved"] = PartnerStatus.Approved,
        ["suspended"] = PartnerStatus.Suspended, ["none"] = PartnerStatus.None,
    };

    [HttpGet, Perm("partners.view")]
    public async Task<IActionResult> List([FromQuery] string? status, [FromQuery] string? q, CancellationToken ct)
    {
        var query = db.PortalUsers.AsNoTracking().Where(u => u.Partner != PartnerStatus.None && u.Phone != null);
        if (status != null && Statuses.TryGetValue(status, out var s)) query = query.Where(u => u.Partner == s);
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            query = query.Where(u => u.Phone!.Contains(term) || (u.ShopName != null && u.ShopName.Contains(term)) ||
                (u.City != null && u.City.Contains(term)) || (u.Country != null && u.Country.Contains(term)) ||
                (u.FirstName != null && u.FirstName.Contains(term)) || (u.LastName != null && u.LastName.Contains(term)));
        }
        // Applications waiting for a decision come first.
        var users = await query.OrderBy(u => u.Partner == PartnerStatus.Pending ? 0 : 1)
            .ThenByDescending(u => u.PartnerAppliedAt ?? u.CreatedAt).Take(500).ToListAsync(ct);
        var phones = users.Select(u => u.Phone!).ToArray();
        var rows = await db.WarrantyRegistrations.AsNoTracking().Where(w => w.InstallerPhone != null && phones.Contains(w.InstallerPhone))
            .Select(w => new { w.Code, Phone = w.InstallerPhone!, w.Status, w.Installed, w.CreatedAt, w.ReviewedAt, w.Rating }).ToListAsync(ct);
        var codes = rows.Select(w => w.Code).ToList();
        // Returns: accepted claims caused by the installation (counted against the installer's score).
        var returnCodes = await db.WarrantyClaims.AsNoTracking()
            .Where(c => codes.Contains(c.WarrantyCode) && c.Decision == ClaimDecision.Accepted && c.Cause == ClaimCause.Installation)
            .Select(c => c.WarrantyCode).ToListAsync(ct);
        var returnsByCode = returnCodes.GroupBy(c => c).ToDictionary(g => g.Key, g => g.Count());
        var cartons = await db.BoxLabels.AsNoTracking().Where(b => b.HolderPhone != null && phones.Contains(b.HolderPhone))
            .GroupBy(b => b.HolderPhone!).Select(g => new { Phone = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Phone, x => x.Count, ct);
        var now = DateTime.UtcNow;
        var work = rows.GroupBy(w => w.Phone).ToDictionary(g => g.Key, g =>
        {
            var approved = g.Count(w => w.Status == WarrantyStatus.Active);
            var rejected = g.Count(w => w.Status == WarrantyStatus.Rejected);
            var returns = g.Sum(w => returnsByCode.GetValueOrDefault(w.Code));
            var score = InstallerScoring.Score(approved, rejected, returns, cartons.GetValueOrDefault(g.Key),
                g.Where(w => w.Status == WarrantyStatus.Active).Select(w => (w.Installed.Year, w.Installed.Month)).Distinct().Count(),
                g.Where(w => w.Status == WarrantyStatus.Active && w.Rating != null).Sum(w => InstallerScoring.RatingPoints(w.Rating!.Value)),
                g.Count(w => InstallerScoring.IsUnfixed(w.Status, w.ReviewedAt)), g.Count(w => InstallerScoring.IsLate(w.Installed, w.CreatedAt)));
            return new { Total = g.Count(), Pending = g.Count(w => w.Status == WarrantyStatus.Pending), Rejected = rejected,
                Last = (DateTime?)g.Max(w => w.CreatedAt), Returns = returns, Score = score };
        });
        // Rank among the listed partners by score (1 = best); partners without any installation share the last place.
        var ranks = users.Select(u => work.GetValueOrDefault(u.Phone!)?.Score ?? 0).Distinct().OrderByDescending(x => x)
            .Select((score, i) => (score, i)).ToDictionary(x => x.score, x => x.i + 1);
        return Ok(new
        {
            partners = users.Select(u =>
            {
                var w = work.GetValueOrDefault(u.Phone!);
                var joined = u.PartnerAppliedAt ?? u.CreatedAt;
                // Installations per month since joining (at least one month).
                var months = Math.Max(1.0, (now - joined).TotalDays / 30.44);
                return new
                {
                    id = u.Id, phone = u.Phone, shopName = u.ShopName, firstName = u.FirstName, lastName = u.LastName,
                    country = u.Country, city = u.City, status = u.Partner.ToString().ToLowerInvariant(), active = u.Active,
                    appliedAt = u.PartnerAppliedAt, reviewedAt = u.PartnerReviewedAt,
                    warranties = w?.Total ?? 0, pendingReview = w?.Pending ?? 0, rejected = w?.Rejected ?? 0, lastInstall = w?.Last,
                    joinedAt = joined, returns = w?.Returns ?? 0, score = w?.Score ?? 0, rank = ranks.GetValueOrDefault(w?.Score ?? 0),
                    perMonth = Math.Round((w?.Total ?? 0) / months, 1),
                    cartons = cartons.GetValueOrDefault(u.Phone!),
                };
            }),
            counts = await db.PortalUsers.Where(u => u.Partner != PartnerStatus.None).GroupBy(u => u.Partner)
                .Select(g => new { Status = g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Status.ToString().ToLowerInvariant(), x => x.Count, ct),
        });
    }

    /// <summary>Adds (or approves) a partner by mobile; the partner then signs in on the site with that mobile.</summary>
    [HttpPost, Perm("partners.edit")]
    public async Task<IActionResult> Add([FromBody] PartnerSaveRequest req, CancellationToken ct)
    {
        string phone;
        try { phone = PortalService.CanonicalPhone(req.Phone); }
        catch (ActivationError ex) { return BadRequest(new { error = ex.Message }); }
        var shop = Clean(req.ShopName, 200);
        if (shop == null) return BadRequest(new { error = "Enter the shop or workshop name." });
        var user = await db.PortalUsers.FirstOrDefaultAsync(u => u.Phone == phone, ct);
        if (user == null) { user = new PortalUser { Phone = phone }; db.PortalUsers.Add(user); }
        var before = user.Partner;
        user.ShopName = shop;
        user.FirstName = Clean(req.FirstName, 100) ?? user.FirstName;
        user.LastName = Clean(req.LastName, 100) ?? user.LastName;
        user.Country = Clean(req.Country, 100) ?? user.Country;
        user.City = Clean(req.City, 100) ?? user.City;
        user.Address = Clean(req.Address, 500) ?? user.Address;
        if (!string.IsNullOrWhiteSpace(req.Email))
        {
            try { user.ContactEmail = PortalService.CanonicalEmail(req.Email); }
            catch (ActivationError ex) { return BadRequest(new { error = ex.Message }); }
        }
        user.Partner = PartnerStatus.Approved;
        user.PartnerAppliedAt ??= DateTime.UtcNow;
        user.PartnerReviewedAt = DateTime.UtcNow;
        AuditLog.Add(db, AuditLog.Actor(User), "partner", phone, before == PartnerStatus.None ? "added" : "updated",
            AuditLog.Diff(("status", before, user.Partner), ("shop", null, shop)));
        await db.SaveChangesAsync(ct);
        return Ok(new { id = user.Id });
    }

    [HttpPost("{id:int}/status"), Perm("partners.edit")]
    public async Task<IActionResult> SetStatus(int id, [FromBody] PartnerStatusRequest req, CancellationToken ct)
    {
        if (req.Status == null || !Statuses.TryGetValue(req.Status, out var next) || next == PartnerStatus.Pending)
            return BadRequest(new { error = "Choose approve, suspend or remove." });
        var user = await db.PortalUsers.FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user == null || user.Partner == PartnerStatus.None) return NotFound(new { error = "Partner not found." });
        var before = user.Partner;
        user.Partner = next;
        user.PartnerReviewedAt = DateTime.UtcNow;
        AuditLog.Add(db, AuditLog.Actor(User), "partner", user.Phone ?? id.ToString(), "status",
            AuditLog.Diff(("status", before, next)), Clean(req.Reason, 1000));
        await db.SaveChangesAsync(ct);
        return Ok(new { status = next.ToString().ToLowerInvariant() });
    }

    /// <summary>
    /// One partner in full: profile (address, map location, contact email), profile and shop photos, and the rolls
    /// (cartons) they ever received, have used on vehicles and still hold without any installation.
    /// </summary>
    [HttpGet("{id:int}"), Perm("partners.view")]
    public async Task<IActionResult> Detail(int id, CancellationToken ct)
    {
        var u = await db.PortalUsers.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id && x.Partner != PartnerStatus.None, ct);
        if (u?.Phone is not { } phone) return NotFound(new { error = "Partner not found." });
        var photos = await db.ProfilePhotos.AsNoTracking().Where(p => p.UserId == id).OrderBy(p => p.Id)
            .Select(p => new { p.Id, p.Kind, p.CreatedAt }).ToListAsync(ct);
        var received = await db.BoxTransfers.AsNoTracking().Where(t => t.ToPhone == phone).Select(t => t.LabelId).Distinct().ToListAsync(ct);
        var held = await db.BoxLabels.AsNoTracking().Where(b => b.HolderPhone == phone)
            .Select(b => new { b.Id, b.Product, b.HeldSince, b.ActivatedAt, b.RemainingLengthM }).ToListAsync(ct);
        // Rolls the installer put on vehicles: cartons in their hands that were activated, plus any roll their warranties name.
        var usedSerials = await db.WarrantyRegistrations.AsNoTracking().Where(w => w.InstallerPhone == phone)
            .Select(w => w.FilmSerial).Distinct().ToListAsync(ct);
        var used = held.Where(b => b.ActivatedAt != null).Select(b => b.Id).Concat(usedSerials.Where(x => !string.IsNullOrEmpty(x))).Distinct().ToList();
        var notInstalled = held.Where(b => b.ActivatedAt == null).OrderByDescending(b => b.HeldSince)
            .Select(b => new { rollNo = b.Id, product = b.Product, heldSince = b.HeldSince }).ToList();
        var bought = received.Concat(held.Select(b => b.Id)).Distinct().Count();
        var warranties = await db.WarrantyRegistrations.AsNoTracking().Where(w => w.InstallerPhone == phone)
            .GroupBy(w => w.Status).Select(g => new { Status = g.Key, Count = g.Count() }).ToListAsync(ct);
        return Ok(new
        {
            id = u.Id, phone, email = u.Email, contactEmail = u.ContactEmail, shopName = u.ShopName, name = u.Name,
            firstName = u.FirstName, lastName = u.LastName, country = u.Country, city = u.City, address = u.Address, job = u.Job,
            latitude = u.Latitude, longitude = u.Longitude, active = u.Active, status = u.Partner.ToString().ToLowerInvariant(),
            createdAt = u.CreatedAt, lastLoginAt = u.LastLoginAt, appliedAt = u.PartnerAppliedAt, reviewedAt = u.PartnerReviewedAt,
            photos,
            rolls = new { bought, used = used.Count, notInstalled = notInstalled.Count, usedRollNos = used.Take(200), notInstalledRolls = notInstalled.Take(200) },
            warranties = warranties.ToDictionary(x => x.Status.ToString().ToLowerInvariant(), x => x.Count),
        });
    }

    [HttpGet("photos/{photoId:long}"), Perm("partners.view")]
    public async Task<IActionResult> Photo(long photoId, CancellationToken ct)
    {
        var photo = await db.ProfilePhotos.AsNoTracking().FirstOrDefaultAsync(p => p.Id == photoId, ct);
        if (photo == null) return NotFound();
        Response.Headers.CacheControl = "private, max-age=600";
        return File(photo.Data, photo.ContentType);
    }

    static string? Clean(string? value, int max)
    {
        var text = (value ?? "").Trim();
        return text.Length == 0 ? null : text.Length > max ? text[..max] : text;
    }
}

public record PartnerSaveRequest(string? Phone, string? ShopName, string? FirstName, string? LastName, string? Country, string? City,
    string? Address = null, string? Email = null);
public record PartnerStatusRequest(string? Status, string? Reason);
