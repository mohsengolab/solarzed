using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Solarzed.Api.Application;
using Solarzed.Api.Domain;
using Solarzed.Api.Infrastructure;

namespace Solarzed.Api.Controllers;

/// <summary>
/// Public-site accounts for representatives, shops and customers: sign in with mobile + SMS code or email + email code,
/// keep a profile (name, country, city, job), see the cartons you hold, pass them on by scanning the carton barcode,
/// see your warranties, and open support tickets.
/// </summary>
[ApiController, Route("api/portal"), Authorize(Policy = "PortalPolicy"), RequestSizeLimit(65536)]
public class PortalController(PortalService portal, BoxTransferService transfers, TransferSms transferSms, AppDbContext db, IConfiguration cfg) : ControllerBase
{
    /// <summary>The signed-in account, resolved from the token's stable id claim.</summary>
    async Task<PortalUser> Me()
    {
        var id = PortalAuth.Id(User) ?? throw new ActivationError(401, "Please sign in again.");
        var user = await portal.ById(id) ?? throw new ActivationError(401, "Please sign in again.");
        if (!user.Active) throw new ActivationError(403, "This account is disabled. Please contact Solarzed support.");
        return user;
    }

    /// <summary>Email codes (sign-in and adding an email) are off unless Portal:EmailVerification is true.</summary>
    bool EmailVerification => cfg.GetValue("Portal:EmailVerification", false);
    ObjectResult EmailOff() => StatusCode(503, new { error = "Email verification is temporarily unavailable. Please sign in with your mobile number." });

    [AllowAnonymous, HttpPost("otp"), EnableRateLimiting("portal-otp")]
    public async Task<IActionResult> SendCode(PortalOtpRequest request, CancellationToken ct)
    {
        try
        {
            var channel = string.Equals(request.Channel, "email", StringComparison.OrdinalIgnoreCase) || (string.IsNullOrWhiteSpace(request.Phone) && !string.IsNullOrWhiteSpace(request.Email)) ? "email" : "sms";
            if (channel == "email" && !EmailVerification) return EmailOff();
            var identifier = channel == "email" ? request.Email : request.Phone;
            var challenge = await portal.SendCode(identifier ?? "", channel, ct);
            return Ok(new { challengeId = challenge.Id, phone = challenge.Phone, email = challenge.Email, channel,
                expiresAt = challenge.ExpiresAt, retryAfterSeconds = portal.Policy.ResendSeconds });
        }
        catch (ActivationError ex) { return StatusCode(ex.Status, new { error = ex.Message }); }
        catch (DbUpdateConcurrencyException) { return Conflict(new { error = "Please retry the verification request." }); }
    }

    [AllowAnonymous, HttpPost("login"), EnableRateLimiting("portal-otp")]
    public async Task<IActionResult> Login(PortalLoginRequest request)
    {
        try
        {
            var user = await portal.Verify(request.ChallengeId, request.Code);
            var token = PortalAuth.Token(user, cfg["Jwt:Key"] ?? throw new InvalidOperationException("Jwt:Key missing"));
            Response.Cookies.Append(PortalAuth.Cookie, token, new CookieOptions
            {
                HttpOnly = true, Secure = Request.IsHttps, SameSite = SameSiteMode.Strict,
                Path = "/api", MaxAge = PortalAuth.Lifetime, IsEssential = true,
            });
            return Ok(PortalService.Shape(user));
        }
        catch (ActivationError ex) { return StatusCode(ex.Status, new { error = ex.Message }); }
        catch (DbUpdateException) { return Conflict(new { error = "Please retry signing in." }); }
    }

    [AllowAnonymous, HttpPost("logout")]
    public IActionResult Logout()
    {
        Response.Cookies.Delete(PortalAuth.Cookie, new CookieOptions { Path = "/api", Secure = Request.IsHttps, SameSite = SameSiteMode.Strict, HttpOnly = true });
        return Ok(new { ok = true });
    }

    [AllowAnonymous, HttpGet("me")]
    public async Task<IActionResult> Session()
    {
        var auth = await HttpContext.AuthenticateAsync(PortalAuth.Scheme);
        PortalMe? me = null;
        if (auth.Succeeded)
        {
            var id = PortalAuth.Id(auth.Principal);
            me = id.HasValue && await portal.ById(id.Value) is { Active: true } user ? PortalService.Shape(user) : null;
        }
        return Ok(new { user = me });
    }

    // ── Profile: who the user is, where they are and what they do ────────────

    [HttpPost("profile")]
    public async Task<IActionResult> Profile([FromBody] PortalProfileRequest request)
    {
        var me = await Me();
        var shop = me.ShopName;
        try { PortalService.ApplyProfile(me, request); }
        catch (ActivationError ex) { return StatusCode(ex.Status, new { error = ex.Message }); }
        if (shop != me.ShopName) AuditLog.Add(db, "portal:" + me.Phone, "partner", me.Phone ?? me.Email ?? "", "renamed", AuditLog.Diff(("shop", shop, me.ShopName)));
        try { await db.SaveChangesAsync(); }
        catch (DbUpdateConcurrencyException) { return Conflict(new { error = "Please retry saving your profile." }); }
        return Ok(PortalService.Shape(me));
    }

    [HttpPost("bind-phone")]
    public async Task<IActionResult> BindPhone([FromBody] PortalBindRequest request, CancellationToken ct)
    {
        try
        {
            var me = await Me();
            var challenge = await portal.SendBindCode(me, request.Identifier, "sms", ct);
            return Ok(new { challengeId = challenge.Id, expiresAt = challenge.ExpiresAt, retryAfterSeconds = portal.Policy.ResendSeconds });
        }
        catch (ActivationError ex) { return StatusCode(ex.Status, new { error = ex.Message }); }
    }

    [HttpPost("bind-phone/verify")]
    public async Task<IActionResult> VerifyPhone([FromBody] PortalBindVerifyRequest request)
    {
        try
        {
            var me = await Me();
            await portal.VerifyBind(me, request.ChallengeId, request.Code);
            return Ok(PortalService.Shape(me));
        }
        catch (ActivationError ex) { return StatusCode(ex.Status, new { error = ex.Message }); }
    }

    [HttpPost("bind-email")]
    public async Task<IActionResult> BindEmail([FromBody] PortalBindRequest request, CancellationToken ct)
    {
        if (!EmailVerification) return EmailOff();
        try
        {
            var me = await Me();
            var challenge = await portal.SendBindCode(me, request.Identifier, "email", ct);
            return Ok(new { challengeId = challenge.Id, expiresAt = challenge.ExpiresAt, retryAfterSeconds = portal.Policy.ResendSeconds });
        }
        catch (ActivationError ex) { return StatusCode(ex.Status, new { error = ex.Message }); }
    }

    [HttpPost("bind-email/verify")]
    public async Task<IActionResult> VerifyEmail([FromBody] PortalBindVerifyRequest request)
    {
        try
        {
            var me = await Me();
            await portal.VerifyBind(me, request.ChallengeId, request.Code);
            return Ok(PortalService.Shape(me));
        }
        catch (ActivationError ex) { return StatusCode(ex.Status, new { error = ex.Message }); }
    }

    // ── Tickets ──────────────────────────────────────────────────────────────

    [HttpPost("tickets")]
    public async Task<IActionResult> CreateTicket([FromBody] PortalTicketRequest request)
    {
        var subject = (request.Subject ?? "").Trim();
        var message = (request.Message ?? "").Trim();
        if (subject.Length is 0 or > 200) return BadRequest(new { error = "Enter a subject of up to 200 characters." });
        if (message.Length is 0 or > 4000) return BadRequest(new { error = "Write your question (up to 4000 characters)." });
        var department = TicketDepartment.Support;
        if (!string.IsNullOrWhiteSpace(request.Department) &&
            (!Enum.TryParse(request.Department.Trim(), true, out department) || !Enum.IsDefined(department)))
            return BadRequest(new { error = "Choose a department: sales or support." });
        var me = await Me();
        var ticket = new Ticket
        {
            Code = "TK-" + Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(4)),
            Subject = subject, Department = department, UserId = me.Id,
            UserPhone = me.Phone, UserEmail = me.Email,
            FirstName = me.FirstName, LastName = me.LastName,
            Country = me.Country, City = me.City, Job = me.Job,
        };
        db.Tickets.Add(ticket);
        db.TicketReplies.Add(new TicketReply { Ticket = ticket, Author = "user", Message = message });
        try { await db.SaveChangesAsync(); }
        catch (DbUpdateException) { ticket.Code = "TK-" + Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(4)); await db.SaveChangesAsync(); }
        return Ok(new { ticket = new { ticket.Id, ticket.Code, ticket.Subject, Status = ticket.Status.ToString().ToLower(), Department = ticket.Department.ToString().ToLower(), ticket.CreatedAt, ticket.UpdatedAt, Replies = 1 } });
    }

    [HttpGet("tickets")]
    public async Task<IActionResult> MyTickets()
    {
        var me = await Me();
        var tickets = await db.Tickets.AsNoTracking().Where(t => t.UserId == me.Id)
            .OrderByDescending(t => t.UpdatedAt).Take(100)
            .Select(t => new { t.Id, t.Code, t.Subject, t.Status, t.Department, t.CreatedAt, t.UpdatedAt, Replies = db.TicketReplies.Count(r => r.TicketId == t.Id) })
            .ToListAsync();
        return Ok(new { tickets });
    }

    [HttpGet("tickets/{id:long}")]
    public async Task<IActionResult> Ticket(long id)
    {
        var me = await Me();
        var ticket = await db.Tickets.AsNoTracking().FirstOrDefaultAsync(t => t.Id == id && t.UserId == me.Id);
        if (ticket == null) return NotFound(new { error = "Ticket not found." });
        var replies = await db.TicketReplies.AsNoTracking().Where(r => r.TicketId == id)
            .OrderBy(r => r.CreatedAt).ThenBy(r => r.Id).ToListAsync();
        return Ok(new { ticket = new { ticket.Id, ticket.Code, ticket.Subject, Status = ticket.Status.ToString().ToLower(), Department = ticket.Department.ToString().ToLower(), ticket.CreatedAt, ticket.UpdatedAt },
            replies = replies.Select(r => new { r.Id, author = r.Author, authorLabel = r.AuthorLabel, r.Message, r.CreatedAt }) });
    }

    [HttpPost("tickets/{id:long}/replies")]
    public async Task<IActionResult> ReplyTicket(long id, [FromBody] PortalTicketReplyRequest request)
    {
        var message = (request.Message ?? "").Trim();
        if (message.Length is 0 or > 4000) return BadRequest(new { error = "Write your message (up to 4000 characters)." });
        var me = await Me();
        var ticket = await db.Tickets.FirstOrDefaultAsync(t => t.Id == id && t.UserId == me.Id);
        if (ticket == null) return NotFound(new { error = "Ticket not found." });
        db.TicketReplies.Add(new TicketReply { TicketId = ticket.Id, Author = "user", Message = message });
        if (ticket.Status != TicketStatus.Open) { ticket.Status = TicketStatus.Open; }
        ticket.UpdatedAt = DateTime.UtcNow;
        ticket.Revision++;
        await db.SaveChangesAsync();
        return Ok(new { ok = true });
    }

    [HttpGet("boxes")]
    public async Task<IActionResult> Boxes()
    {
        var me = await Me();
        return Ok(me.Phone is { } phone ? await transfers.Mine(phone) : new MyBoxes([], []));
    }

    /// <summary>One roll the account holds, with the meters left, its installations and its hand-overs.</summary>
    [HttpGet("boxes/{id}")]
    public async Task<IActionResult> Box(string id)
    {
        var me = await Me();
        if (me.Phone is not { } phone) return NotFound(new { error = "This roll is not in your account." });
        try { return Ok(await transfers.Detail(id, phone)); }
        catch (ActivationError ex) { return StatusCode(ex.Status, new { error = ex.Message }); }
    }

    [HttpPost("boxes/transfer")]
    public async Task<IActionResult> Transfer(PortalTransferRequest request)
    {
        var me = await Me();
        if (me.Phone is not { } phone)
            return BadRequest(new { error = "Add and verify your mobile number first; cartons are handed over by mobile number." });
        try { return Ok(await transferSms.Notify(await transfers.TransferAsHolderTo(request, phone), HttpContext.RequestAborted)); }
        catch (ActivationError ex) { return StatusCode(ex.Status, new { error = ex.Message }); }
    }

    /// <summary>The receiver's name for a mobile or email, shown before the sender confirms a transfer.</summary>
    [HttpGet("recipient"), EnableRateLimiting("recipient-lookup")]
    public async Task<IActionResult> Recipient([FromQuery] string? phone, [FromQuery] string? email)
    {
        var me = await Me();
        if (me.Phone is not { } mine)
            return BadRequest(new { error = "Add and verify your mobile number first; cartons are handed over by mobile number." });
        if (string.IsNullOrWhiteSpace(phone) && string.IsNullOrWhiteSpace(email)) return BadRequest(new { error = "Enter the receiver's mobile number or email." });
        try { return Ok(await transfers.Recipient(phone, email, mine)); }
        catch (ActivationError ex) { return StatusCode(ex.Status, new { error = ex.Message }); }
    }

    // ── Installer partners ──────────────────────────────────────────────────

    [HttpPost("partner/apply")]
    public async Task<IActionResult> ApplyPartner([FromBody] PartnerApplyRequest request)
    {
        try
        {
            var me = await Me();
            var before = me.Partner;
            PortalService.Apply(me, request);
            if (before != me.Partner) AuditLog.Add(db, "portal:" + me.Phone, "partner", me.Phone!, "applied", AuditLog.Diff(("status", before, me.Partner), ("shop", null, me.ShopName)));
            await db.SaveChangesAsync();
            return Ok(PortalService.Shape(me));
        }
        catch (ActivationError ex) { return StatusCode(ex.Status, new { error = ex.Message }); }
    }

    [HttpGet("partner/warranties")]
    public async Task<IActionResult> InstallerWarranties()
    {
        var me = await Me();
        if (me.Partner != PartnerStatus.Approved || me.Phone is not { } phone) return Ok(new { warranties = Array.Empty<InstallerWarranty>() });
        return Ok(new { warranties = await portal.Installed(phone) });
    }

    /// <summary>
    /// The warranty service requests the signed-in owner opened (or the counter opened for them) on warranties
    /// registered to their mobile, with where each one is and how it was decided. Costs and staff notes stay internal.
    /// </summary>
    [HttpGet("claims")]
    public async Task<IActionResult> MyClaims([FromQuery(Name = "ref")] string? warrantyRef = null)
    {
        var me = await Me();
        if (me.Phone is not { } phone) return Ok(new { claims = Array.Empty<object>() });
        var variants = PortalService.PhoneVariants(phone);
        // Optional: only the requests on one warranty (the card the owner is looking at). Refs are not stable
        // across calls, so the browser cannot filter them itself.
        var only = warrantyRef is null ? null : Confidential.Unref(warrantyRef);
        if (warrantyRef is not null && only is null) return Ok(new { claims = Array.Empty<object>() });
        var mine = await db.WarrantyRegistrations.AsNoTracking().Where(w => variants.Contains(w.Phone) && (only == null || w.Code == only))
            .Select(w => new { w.Code, w.Make, w.Model, w.Plate, w.Type }).ToListAsync();
        var codes = mine.Select(w => w.Code).ToList();
        var rows = await db.WarrantyClaims.AsNoTracking().Where(c => codes.Contains(c.WarrantyCode))
            .OrderByDescending(c => c.CreatedAt).Take(100).ToListAsync();
        var byCode = mine.ToDictionary(w => w.Code);
        var photos = await db.ClaimPhotos.AsNoTracking().Where(p => rows.Select(r => r.Id).Contains(p.ClaimId))
            .GroupBy(p => p.ClaimId).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.Count);
        return Ok(new
        {
            claims = rows.Select(c =>
            {
                var w = byCode[c.WarrantyCode];
                return new
                {
                    c.Id, WarrantyRef = Confidential.Ref(c.WarrantyCode, null), w.Make, w.Model,
                    Plate = WarrantyService.MaskPlate(w.Plate), Type = w.Type.ToString().ToLower(),
                    c.Description, Stage = c.Stage.ToString(), Decision = c.Decision.ToString(), Remedy = c.Remedy.ToString(),
                    c.DecisionNote, c.RequiredDocuments, Photos = photos.GetValueOrDefault(c.Id),
                    c.CreatedAt, c.UpdatedAt, c.DecidedAt, c.ClosedAt,
                };
            }),
        });
    }

    [HttpGet("warranties")]
    public async Task<IActionResult> Warranties()
    {
        var me = await Me();
        return Ok(new { warranties = me.Phone is { } phone ? await portal.Warranties(phone) : Array.Empty<WarrantyPublic>() });
    }

    /// <summary>The owner rates the installer of an active warranty (1–5 stars); it counts in the installer's score.</summary>
    [HttpPost("warranties/{reference}/rating")]
    public async Task<IActionResult> Rate(string reference, [FromBody] PortalRatingRequest request, CancellationToken ct)
    {
        if (request.Stars is < 1 or > 5) return BadRequest(new { error = "Choose 1 to 5 stars." });
        var me = await Me();
        var code = Confidential.Unref(reference);
        if (code == null || me.Phone is not { } phone) return NotFound(new { error = "Warranty not found." });
        var variants = PortalService.PhoneVariants(phone);
        var w = await db.WarrantyRegistrations.FirstOrDefaultAsync(x => x.Code == code && variants.Contains(x.Phone), ct);
        if (w == null) return NotFound(new { error = "Warranty not found." });
        if (w.Status != WarrantyStatus.Active || w.InstallerPhone == null)
            return Conflict(new { error = "Only an active warranty registered by an installer can be rated." });
        AuditLog.Add(db, "portal:" + phone, "warranty", w.Code, "rated", AuditLog.Diff(("rating", w.Rating, request.Stars)));
        w.Rating = request.Stars;
        await db.SaveChangesAsync(ct);
        return Ok(new { rating = w.Rating });
    }

    // ── Returns (مرجوعی): customer claims on the installer's installations, and the installer's score ──

    /// <summary>
    /// Claims customers opened on warranties this installer registered, with how each was decided, and the installer's
    /// score: returns the counter accepted as an installation fault cost points (see <see cref="InstallerScoring"/>).
    /// </summary>
    [HttpGet("returns")]
    public async Task<IActionResult> Returns(CancellationToken ct)
    {
        var me = await Me();
        if (me.Phone is not { } phone || me.Partner != PartnerStatus.Approved) return Ok(new { items = Array.Empty<object>(), score = (object?)null });
        var installs = await db.WarrantyRegistrations.AsNoTracking().Where(w => w.InstallerPhone == phone)
            .Select(w => new { w.Code, w.Status, w.Make, w.Model, w.Plate, w.Installed, w.Rating, w.CreatedAt, w.ReviewedAt }).ToListAsync(ct);
        var codes = installs.Select(w => w.Code).ToList();
        var claims = await db.WarrantyClaims.AsNoTracking().Where(c => codes.Contains(c.WarrantyCode)).OrderByDescending(c => c.CreatedAt).ToListAsync(ct);
        var byCode = installs.ToDictionary(w => w.Code);
        var approved = installs.Count(w => w.Status == WarrantyStatus.Active);
        var rejected = installs.Count(w => w.Status == WarrantyStatus.Rejected);
        var returns = claims.Count(InstallerScoring.IsReturn);
        // Purchases: rolls transferred to this mobile and still held, used or not.
        var rolls = await db.BoxLabels.CountAsync(b => b.HolderPhone == phone, ct);
        var activeMonths = installs.Where(w => w.Status == WarrantyStatus.Active).Select(w => (w.Installed.Year, w.Installed.Month)).Distinct().Count();
        var stars = installs.Where(w => w.Status == WarrantyStatus.Active && w.Rating != null).Select(w => w.Rating!.Value).ToList();
        var ratingPoints = stars.Sum(InstallerScoring.RatingPoints);
        var unfixed = installs.Count(w => InstallerScoring.IsUnfixed(w.Status, w.ReviewedAt));
        var late = installs.Count(w => InstallerScoring.IsLate(w.Installed, w.CreatedAt));
        var score = InstallerScoring.Score(approved, rejected, returns, rolls, activeMonths, ratingPoints, unfixed, late);
        return Ok(new
        {
            items = claims.Select(c =>
            {
                var w = byCode[c.WarrantyCode];
                return new
                {
                    c.Id, c.CreatedAt, c.Description,
                    stage = c.Stage.ToString().ToLowerInvariant(), decision = c.Decision.ToString().ToLowerInvariant(),
                    cause = c.Cause.ToString().ToLowerInvariant(), c.DecisionNote,
                    w.Make, w.Model, plate = WarrantyService.MaskPlate(w.Plate), w.Installed,
                    penalty = InstallerScoring.IsReturn(c) ? InstallerScoring.PerReturn : 0,
                };
            }),
            score = new { approved, rejected, returns, unfixed, late, open = claims.Count(c => c.Stage != ClaimStage.Closed && c.Decision == ClaimDecision.None), points = score,
                rolls, activeMonths, ratings = stars.Count, averageRating = stars.Count == 0 ? (double?)null : Math.Round(stars.Average(), 1), ratingPoints,
                tier = InstallerScoring.Tier(score), rules = InstallerScoring.Rules },
        });
    }

    // ── Installation photos: the vehicle's owner and the installer who registered it can see them ──

    /// <summary>The installation photos of a warranty the signed-in user owns or installed.</summary>
    [HttpGet("warranties/{reference}/photos")]
    public async Task<IActionResult> WarrantyPhotos(string reference, CancellationToken ct)
    {
        var me = await Me();
        var code = Confidential.Unref(reference);
        if (code == null || me.Phone is not { } phone || !await portal.CanSeePhotos(phone, code, ct)) return NotFound(new { error = "Warranty not found." });
        var items = await db.WarrantyPhotos.AsNoTracking().Where(p => p.WarrantyCode == code).OrderBy(p => p.Id)
            .Select(p => new { p.Id, p.Kind, p.CreatedAt }).ToListAsync(ct);
        return Ok(new { items });
    }

    [HttpGet("photos/{id:long}")]
    public async Task<IActionResult> Photo(long id, CancellationToken ct)
    {
        var me = await Me();
        var photo = await db.WarrantyPhotos.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct);
        if (photo == null || me.Phone is not { } phone || !await portal.CanSeePhotos(phone, photo.WarrantyCode, ct)) return NotFound();
        Response.Headers.CacheControl = "private, max-age=600";
        return File(photo.Data, photo.ContentType);
    }

    // ── Profile pictures: one profile picture and up to two photos of the shop / workshop ──

    const long ProfilePhotoLimit = PhotoRules.MaxBytes + 65536;

    [HttpGet("profile/photos")]
    public async Task<IActionResult> ProfilePhotos(CancellationToken ct)
    {
        var me = await Me();
        var items = await db.ProfilePhotos.AsNoTracking().Where(p => p.UserId == me.Id).OrderBy(p => p.Id)
            .Select(p => new { p.Id, p.Kind, p.CreatedAt }).ToListAsync(ct);
        return Ok(new { items });
    }

    /// <summary>Multipart form with "kind" (avatar or shop) and one image file. A new profile picture replaces the old one.</summary>
    [HttpPost("profile/photos"), RequestSizeLimit(ProfilePhotoLimit), RequestFormLimits(MultipartBodyLengthLimit = ProfilePhotoLimit)]
    public async Task<IActionResult> AddProfilePhoto(CancellationToken ct)
    {
        var me = await Me();
        if (!Request.HasFormContentType) return BadRequest(new { error = "Send the form with the photos." });
        try
        {
            var form = await Request.ReadFormAsync(ct);
            var kind = form["kind"].ToString().Trim().ToLowerInvariant();
            if (!ProfilePhoto.Kinds.Contains(kind)) return BadRequest(new { error = "Unknown photo type." });
            if (form.Files.Count != 1) return BadRequest(new { error = "Choose one photo." });
            var file = form.Files[0];
            if (file.Length == 0 || file.Length > PhotoRules.MaxBytes) return BadRequest(new { error = "Each photo must be smaller than 4 MB." });
            using var buffer = new MemoryStream();
            await file.CopyToAsync(buffer, ct);
            var data = buffer.ToArray();
            var type = PhotoRules.Sniff(data);
            if (type == null) return BadRequest(new { error = "Photos must be JPEG, PNG or WebP images." });

            var existing = await db.ProfilePhotos.Where(p => p.UserId == me.Id && p.Kind == kind).ToListAsync(ct);
            if (kind == "avatar") db.ProfilePhotos.RemoveRange(existing);
            else if (existing.Count >= ProfilePhoto.MaxShopPhotos)
                return BadRequest(new { error = "You can add at most 2 shop photos. Remove one first." });
            var photo = new ProfilePhoto { UserId = me.Id, Kind = kind, ContentType = type, Data = data, SizeBytes = data.Length };
            db.ProfilePhotos.Add(photo);
            await db.SaveChangesAsync(ct);
            return Ok(new { photo.Id, photo.Kind, photo.CreatedAt });
        }
        catch (InvalidDataException) { return BadRequest(new { error = "The photos are too large." }); }
    }

    [HttpDelete("profile/photos/{id:long}")]
    public async Task<IActionResult> DeleteProfilePhoto(long id, CancellationToken ct)
    {
        var me = await Me();
        var photo = await db.ProfilePhotos.FirstOrDefaultAsync(p => p.Id == id && p.UserId == me.Id, ct);
        if (photo == null) return NotFound(new { error = "Photo not found." });
        db.ProfilePhotos.Remove(photo);
        await db.SaveChangesAsync(ct);
        return Ok(new { ok = true });
    }

    [HttpGet("profile/photos/{id:long}")]
    public async Task<IActionResult> ProfilePhotoFile(long id, CancellationToken ct)
    {
        var me = await Me();
        var photo = await db.ProfilePhotos.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id && p.UserId == me.Id, ct);
        if (photo == null) return NotFound();
        Response.Headers.CacheControl = "private, max-age=600";
        return File(photo.Data, photo.ContentType);
    }
}

public record PortalRatingRequest(int Stars);
public record PortalOtpRequest(string? Phone, string? Email, string? Channel);
public record PortalLoginRequest(string ChallengeId, string Code);
public record PortalBindRequest(string Identifier);
public record PortalBindVerifyRequest(string ChallengeId, string Code);
public record PortalTicketRequest(string? Subject, string? Message, string? Department = null);
public record PortalTicketReplyRequest(string? Message);
