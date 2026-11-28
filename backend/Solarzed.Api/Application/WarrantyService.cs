using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Solarzed.Api.Domain;
using Solarzed.Api.Infrastructure;

namespace Solarzed.Api.Application;

public record RegisterRequest(
    string Type,
    string Make, string Model, string Owner, string Phone, string Plate, string Vin,
    string FilmSerial, string? InvoiceNumber, string Installed,
    string SellerName, string SellerPhone, string Installer,
    string[]? Windows, string[]? Panels,
    Dictionary<string, GlassSize>? GlassSizes = null);

/// <summary>The size of the film cut for one glass, in centimetres (older clients only; no longer asked for).</summary>
public record GlassSize(decimal LengthCm, decimal WidthCm);

/// <summary>What the owner and installer see of a warranty. <c>Ref</c> is an opaque handle: the warranty number itself is never shown to them.</summary>
public record WarrantyPublic(
    string Ref, string Type, string Make, string Model, string VinMasked,
    string Plate, string FilmSerial, string InvoiceNumber, DateOnly Installed,
    string SellerName, string SellerPhoneMasked, string Installer,
    string[] Areas, string Status, string StatusLabel,
    string? StatusNote, CoveragePublic? Coverage, string[] Flags, decimal? UsedLengthM = null, string? CardLink = null);

public record WarrantyLimitedPublic(
    string Type, string Make, string Model, string Plate, string FilmSerial,
    DateOnly Installed, string SellerName, string Status, string StatusLabel);

/// <summary>Public certificate check: enough to confirm coverage, nothing that identifies the owner or the vehicle.</summary>
public record WarrantyCheckPublic(
    string Type, string Make, string Model, DateOnly Installed, string[] Areas,
    string Status, string StatusLabel, string? StatusNote, CoveragePublic? Coverage);

public record CoveragePublic(DateOnly? FilmEnds, DateOnly? InstallEnds);

public static class WarrantyService
{
    static readonly string[] ValidWindows = ["windshield", "left-front", "right-front", "left-rear", "right-rear", "rear", "sunroof"];
    static readonly string[] ValidPanels = [
        "hood", "front-bumper", "roof", "trunk", "rear-bumper",
        "left-front-fender", "right-front-fender", "left-doors", "right-doors",
        "left-rear-quarter", "right-rear-quarter", "mirrors"];

    /// <summary>Shortest film length (cm) each glass takes; the meters used must cover the sum for the selected glass.</summary>
    public static readonly IReadOnlyDictionary<string, decimal> MinGlassLengthCm = new Dictionary<string, decimal>
    {
        ["windshield"] = 100,
        ["left-front"] = 80, ["right-front"] = 80, ["left-rear"] = 80, ["right-rear"] = 80,
        ["rear"] = 100,
        ["sunroof"] = 0,
    };

    /// <summary>The windshield needs film at least this wide (cm); a narrower roll cannot cover it.</summary>
    public const decimal WindshieldMinWidthCm = 100;

    /// <summary>Least film any window-film installation uses: four side windows (user, 2026-11-28).</summary>
    public const decimal MinFilmUsedM = 3.2m;

    /// <summary>
    /// Why the film used can't cover the selected glass, or null. The meters are required, must reach the sum of each
    /// glass's minimum length, and a windshield needs a roll at least 100 cm wide (when the roll's width is known).
    /// </summary>
    public static string? CheckFilmLength(string[] windows, decimal? usedM, decimal? rollWidthCm)
    {
        if (windows.Contains("windshield") && rollWidthCm is { } width && width < WindshieldMinWidthCm)
            return $"This roll is {width:0.##} cm wide; the windshield needs film at least {WindshieldMinWidthCm:0} cm wide.";
        if (usedM is not { } used || used <= 0) return "Enter the film used in meters.";
        var needed = Math.Max(MinFilmUsedM, windows.Sum(w => MinGlassLengthCm.TryGetValue(w, out var cm) ? cm : 0) / 100m);
        if (used < needed)
            return $"{used:0.##} m of film cannot cover the {windows.Length} selected windows; they need at least {needed:0.##} m.";
        return null;
    }

    static readonly Regex VinRx = new(@"^[A-HJ-NPR-Z0-9]{17}$", RegexOptions.Compiled);
    static readonly Regex PhoneRx = new(@"^\+?\d{7,15}$", RegexOptions.Compiled);

    public static string NormalizePhone(string raw)
    {
        var s = raw
            .Replace('۰', '0').Replace('۱', '1').Replace('۲', '2').Replace('۳', '3')
            .Replace('۴', '4').Replace('۵', '5').Replace('۶', '6').Replace('۷', '7')
            .Replace('۸', '8').Replace('۹', '9')
            .Replace('٠', '0').Replace('١', '1').Replace('٢', '2').Replace('٣', '3')
            .Replace('٤', '4').Replace('٥', '5').Replace('٦', '6').Replace('٧', '7')
            .Replace('٨', '8').Replace('٩', '9');
        return Regex.Replace(s, @"[\s()\-]", "");
    }

    public static string GenerateCode(int length = 16)
    {
        length = Math.Clamp(length, 6, 29);
        var chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        var code = new char[length];
        for (var i = 0; i < length; i++) code[i] = chars[RandomNumberGenerator.GetInt32(chars.Length)];
        return "SZ-" + new string(code);
    }

    public static (string? Error, WarrantyRegistration? Entity) Validate(RegisterRequest req, int codeLength = 16)
    {
        if (string.IsNullOrWhiteSpace(req.Make)) return ("make required", null);
        if (string.IsNullOrWhiteSpace(req.Model)) return ("model required", null);
        if (string.IsNullOrWhiteSpace(req.Owner)) return ("owner required", null);
        if (string.IsNullOrWhiteSpace(req.Phone)) return ("phone required", null);
        if (string.IsNullOrWhiteSpace(req.Plate)) return ("plate required", null);
        if (string.IsNullOrWhiteSpace(req.Vin)) return ("vin required", null);
        if (string.IsNullOrWhiteSpace(req.FilmSerial)) return ("filmSerial required", null);
        if (string.IsNullOrWhiteSpace(req.Installed)) return ("installed required", null);
        if (string.IsNullOrWhiteSpace(req.SellerName)) return ("sellerName required", null);
        if (string.IsNullOrWhiteSpace(req.SellerPhone)) return ("sellerPhone required", null);
        if (string.IsNullOrWhiteSpace(req.Installer)) return ("installer required", null);

        if (req.Type is not null && req.Type.ToLowerInvariant() is not ("tint" or "ppf"))
            return ("type invalid", null);

        var vin = Regex.Replace(req.Vin.ToUpperInvariant(), @"[\s-]", "");
        if (!VinRx.IsMatch(vin)) return ("vin invalid (17 chars A-Z 0-9, no I O Q)", null);

        var phone = NormalizePhone(req.Phone.Trim());
        if (!PhoneRx.IsMatch(phone)) return ("phone invalid", null);
        phone = PortalService.CanonicalPhone(phone);

        var sellerPhone = NormalizePhone(req.SellerPhone.Trim());
        if (!PhoneRx.IsMatch(sellerPhone)) return ("sellerPhone invalid", null);
        sellerPhone = PortalService.CanonicalPhone(sellerPhone);

        if (!DateOnly.TryParseExact(req.Installed, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.None, out var installed))
            return ("installed date invalid (YYYY-MM-DD)", null);
        if (installed > DateOnly.FromDateTime(DateTime.UtcNow))
            return ("installed date cannot be in the future", null);

        var type = req.Type?.ToLower() == "ppf" ? WarrantyType.Ppf : WarrantyType.Tint;

        string[] areas;
        if (type == WarrantyType.Tint)
        {
            areas = req.Windows ?? [];
            var invalid = areas.Except(ValidWindows).ToArray();
            if (invalid.Length > 0) return ($"unknown windows: {string.Join(", ", invalid)}", null);
        }
        else
        {
            areas = req.Panels ?? [];
            var invalid = areas.Except(ValidPanels).ToArray();
            if (invalid.Length > 0) return ($"unknown panels: {string.Join(", ", invalid)}", null);
        }

        if (areas.Length == 0 || areas.Distinct().Count() != areas.Length)
            return ("select at least one area without duplicates", null);

        var code = GenerateCode(codeLength);
        var entity = new WarrantyRegistration
        {
            Code = code,
            Type = type,
            Make = req.Make.Trim(),
            Model = req.Model.Trim(),
            Owner = req.Owner.Trim(),
            Phone = phone,
            Plate = req.Plate.Trim().ToUpperInvariant(),
            Vin = vin,
            FilmSerial = req.FilmSerial.Trim(),
            InvoiceNumber = (req.InvoiceNumber ?? "").Trim(),  // optional
            Installed = installed,
            SellerName = req.SellerName.Trim(),
            SellerPhone = sellerPhone,
            Installer = req.Installer.Trim(),
            AreasJson = JsonSerializer.Serialize(areas),
            GlassSizesJson = type == WarrantyType.Tint && req.GlassSizes != null && areas.All(req.GlassSizes.ContainsKey)
                ? JsonSerializer.Serialize(areas.ToDictionary(a => a, a => req.GlassSizes[a])) : null,
            FlagsJson = "[]"
        };
        return (null, entity);
    }

    public static async Task<string[]> AssessFlags(WarrantyRegistration reg, AppDbContext db)
    {
        var flags = new List<string>();
        var roll = await db.Rolls.FirstOrDefaultAsync(r => r.Id == reg.FilmSerial);
        if (roll == null)
        {
            flags.Add("roll_unknown");
        }
        else
        {
            if (roll.Qc != RollQc.Approved) flags.Add("roll_not_approved");
            if (roll.Status == RollStatus.InStock) flags.Add("roll_not_distributed");
            if (roll.Status == RollStatus.Void) flags.Add("roll_void");
            if ((reg.Type == WarrantyType.Tint) != (roll.Type == WarrantyType.Tint))
                flags.Add("type_mismatch");
        }
        var vinRepeat = await db.WarrantyRegistrations.AnyAsync(w =>
            w.Vin == reg.Vin && w.Type == reg.Type && w.Code != reg.Code && w.Status != WarrantyStatus.Rejected);
        if (vinRepeat) flags.Add("vin_repeat");

        return [.. flags];
    }

    /// <summary>The plate as shown on the gold card: like the VIN, only its first and last characters stay readable.</summary>
    public static string MaskPlate(string plate)
    {
        var p = plate.Trim();
        if (p.Length <= 3) return new string('•', p.Length);
        var keep = p.Length >= 7 ? 2 : 1;
        return p[..keep] + "••••" + p[^keep..];
    }

    public static WarrantyPublic ToPublic(WarrantyRegistration w)
    {
        var vin = w.Vin;
        var vinMasked = vin.Length >= 9 ? vin[..3] + "••••" + vin[^6..] : vin;
        var sp = w.SellerPhone;
        var spMasked = sp.Length > 4 ? sp[..2] + "****" + sp[^2..] : sp;

        var areas = JsonSerializer.Deserialize<string[]>(w.AreasJson) ?? [];

        var statusLabel = w.Status switch
        {
            WarrantyStatus.Pending => "Pending review",
            WarrantyStatus.Active => "Active warranty",
            WarrantyStatus.Rejected => "Not covered",
            _ => "Unknown"
        };

        CoveragePublic? coverage = null;
        if (w.Status == WarrantyStatus.Active)
            coverage = new CoveragePublic(w.FilmEnds, null);   // one warranty only: no installation warranty

        string? statusNote = null;
        if (w.Status == WarrantyStatus.Rejected && !string.IsNullOrWhiteSpace(w.ReviewNote))
            statusNote = w.ReviewNote;

        return new WarrantyPublic(
            Ref: Confidential.Ref(w.Code, null), Type: w.Type.ToString().ToLower(),
            Make: w.Make, Model: w.Model, VinMasked: vinMasked, Plate: w.Plate,
            FilmSerial: w.FilmSerial, InvoiceNumber: w.InvoiceNumber, Installed: w.Installed,
            SellerName: w.SellerName, SellerPhoneMasked: spMasked, Installer: w.Installer,
            Areas: areas, Status: w.Status.ToString().ToLower(), StatusLabel: statusLabel,
            StatusNote: statusNote, Coverage: coverage, Flags: [], UsedLengthM: w.UsedLengthM);
    }

    public static WarrantyCheckPublic ToCheck(WarrantyRegistration w)
    {
        var full = ToPublic(w);
        return new WarrantyCheckPublic(full.Type, full.Make, full.Model, full.Installed, full.Areas,
            full.Status, full.StatusLabel, full.StatusNote, full.Coverage);
    }

    public static WarrantyLimitedPublic ToLimitedPublic(WarrantyRegistration w)
    {
        var statusLabel = w.Status switch
        {
            WarrantyStatus.Pending => "Pending review",
            WarrantyStatus.Active => "Active warranty",
            WarrantyStatus.Rejected => "Not covered",
            _ => "Unknown"
        };
        return new WarrantyLimitedPublic(
            Type: w.Type.ToString().ToLower(),
            Make: w.Make, Model: w.Model, Plate: w.Plate, FilmSerial: w.FilmSerial,
            Installed: w.Installed,
            SellerName: w.SellerName,
            Status: w.Status.ToString().ToLower(), StatusLabel: statusLabel);
    }

    public static DateOnly AddYears(DateOnly date, int years) =>
        date.AddYears(years).AddDays(-1);  // N years − 1 day
}
