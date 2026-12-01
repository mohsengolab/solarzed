using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Solarzed.Api.Application;
using Solarzed.Api.Domain;
using Solarzed.Api.Infrastructure;

namespace Solarzed.Api.Controllers;

/// <summary>
/// Admin «آمار»: sales (rolls), installations, installers and geography from one request, with shared filters
/// (date range, country, model, installer). A roll is not a vehicle: one roll can cover several cars, so rolls,
/// installations (vehicles) and warranties are always counted separately.
/// </summary>
[ApiController, Route("api/admin/stats"), Authorize(Policy = "StaffPolicy")]
public class StatsController(AppDbContext db) : ControllerBase
{
    public class StatsFilter
    {
        public DateOnly? From { get; set; }
        public DateOnly? To { get; set; }
        public string? Country { get; set; }
        public string? Model { get; set; }
        public string? Installer { get; set; }
    }

    static string Month(DateTime d) => $"{d:yyyy-MM}";
    static string Month(DateOnly d) => $"{d:yyyy-MM}";

    [HttpGet, Perm("stats.view")]
    public async Task<IActionResult> Get([FromQuery] StatsFilter f, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var today = DateOnly.FromDateTime(now);
        // Without a range: the last 12 months.
        var to = f.To ?? today;
        var from = f.From ?? new DateOnly(to.Year, to.Month, 1).AddMonths(-11);
        if (from > to) (from, to) = (to, from);
        var fromTime = from.ToDateTime(TimeOnly.MinValue);
        var toTime = to.AddDays(1).ToDateTime(TimeOnly.MinValue);
        var model = string.IsNullOrWhiteSpace(f.Model) ? null : f.Model.Trim();
        var country = string.IsNullOrWhiteSpace(f.Country) ? null : f.Country.Trim();
        var installerPhone = string.IsNullOrWhiteSpace(f.Installer) ? null : f.Installer.Trim();

        // ── Source rows (small tables; aggregated in memory) ──
        var products = await db.Products.AsNoTracking().Select(p => new { p.Code, p.Name }).ToListAsync(ct);
        var rolls = await db.Rolls.AsNoTracking()
            .Select(r => new { r.Id, r.ModelCode, r.Status, r.ReceivedAt, r.LengthM }).ToListAsync(ct);
        var rollModel = rolls.ToDictionary(r => r.Id, r => r.ModelCode);
        var allWarranties = await db.WarrantyRegistrations.AsNoTracking()
            .Select(w => new { w.Code, w.RollId, w.Status, w.Installed, w.CreatedAt, w.Make, w.UsedLengthM, w.Country, w.InstallerPhone, w.Installer })
            .ToListAsync(ct);
        var partners = await db.PortalUsers.AsNoTracking().Where(u => u.Partner != PartnerStatus.None && u.Phone != null)
            .Select(u => new { Phone = u.Phone!, u.Partner, u.ShopName, u.FirstName, u.LastName, u.City, u.Country, u.PartnerReviewedAt })
            .ToListAsync(ct);
        var partnerByPhone = partners.GroupBy(p => p.Phone).ToDictionary(g => g.Key, g => g.First());
        var claims = await db.WarrantyClaims.AsNoTracking()
            .Select(c => new { c.WarrantyCode, c.Stage, c.Decision, c.Cause, c.CreatedAt }).ToListAsync(ct);
        var labels = await db.BoxLabels.AsNoTracking().Where(b => b.RollId != null)
            .Select(b => new { RollId = b.RollId!, b.HolderPhone, b.ActivatedAt }).ToListAsync(ct);

        string? ModelOf(string? rollId) => rollId != null && rollModel.TryGetValue(rollId, out var m) ? m : null;
        string CountryOf(string? warrantyCountry, string? phone) =>
            !string.IsNullOrWhiteSpace(warrantyCountry) ? warrantyCountry.Trim()
            : phone != null && partnerByPhone.TryGetValue(phone, out var p) && !string.IsNullOrWhiteSpace(p.Country) ? p.Country.Trim() : "—";

        // ── Filtered sets ──
        var warranties = allWarranties.Where(w =>
            w.Installed >= from && w.Installed <= to
            && (model == null || ModelOf(w.RollId) == model)
            && (country == null || CountryOf(w.Country, w.InstallerPhone) == country)
            && (installerPhone == null || w.InstallerPhone == installerPhone)).ToList();
        var received = rolls.Where(r => r.ReceivedAt >= fromTime && r.ReceivedAt < toTime && (model == null || r.ModelCode == model)).ToList();
        var codes = warranties.Select(w => w.Code).ToHashSet();
        var periodClaims = claims.Where(c => codes.Contains(c.WarrantyCode)).ToList();

        // ── KPIs ──
        var meters = warranties.Sum(w => w.UsedLengthM ?? 0);
        var metered = warranties.Count(w => w.UsedLengthM is > 0);
        var active = warranties.Count(w => w.Status == WarrantyStatus.Active);
        var installerPhones = warranties.Where(w => w.InstallerPhone != null).Select(w => w.InstallerPhone!).ToHashSet();
        var since30 = now.AddDays(-30);
        var approvedPartners = partners.Where(p => p.Partner == PartnerStatus.Approved).ToList();
        var labelsByRoll = labels.GroupBy(l => l.RollId).ToDictionary(g => g.Key, g => g.ToList());
        var rollsUsed = warranties.Where(w => w.RollId != null).Select(w => w.RollId!).ToHashSet();
        var stockRolls = rolls.Where(r => model == null || r.ModelCode == model).ToList();
        var kpis = new
        {
            rollsReceived = received.Count,
            rollsInStock = stockRolls.Count(r => r.Status == RollStatus.InStock && !(labelsByRoll.TryGetValue(r.Id, out var l) && l.Any(x => x.HolderPhone != null || x.ActivatedAt != null))),
            rollsWithPartners = stockRolls.Count(r => labelsByRoll.TryGetValue(r.Id, out var l) && l.Any(x => x.HolderPhone != null) && !rollsUsed.Contains(r.Id)),
            rollsUsed = rollsUsed.Count,
            installations = warranties.Count,
            activeWarranties = active,
            pendingWarranties = warranties.Count(w => w.Status == WarrantyStatus.Pending),
            rejectedWarranties = warranties.Count(w => w.Status == WarrantyStatus.Rejected),
            activationRate = warranties.Count == 0 ? 0 : Math.Round(100.0 * active / warranties.Count, 1),
            installers = approvedPartners.Count,
            activeInstallers = allWarranties.Where(w => w.InstallerPhone != null && w.CreatedAt >= since30).Select(w => w.InstallerPhone).Distinct().Count(),
            distributors = labels.Where(l => l.HolderPhone != null && !(partnerByPhone.TryGetValue(l.HolderPhone, out var p) && p.Partner == PartnerStatus.Approved))
                .Select(l => l.HolderPhone).Distinct().Count(),
            metersUsed = Math.Round(meters, 2),
            avgMetersPerVehicle = metered == 0 ? 0 : Math.Round(meters / metered, 2),
            vehiclesPerRoll = rollsUsed.Count == 0 ? 0 : Math.Round((double)warranties.Count(w => w.RollId != null) / rollsUsed.Count, 2),
            avgInstallsPerInstaller = installerPhones.Count == 0 ? 0 : Math.Round((double)warranties.Count(w => w.InstallerPhone != null) / installerPhones.Count, 1),
            openClaims = periodClaims.Count(c => c.Stage != ClaimStage.Closed),
            returns = periodClaims.Count(c => c.Decision == ClaimDecision.Accepted && c.Cause == ClaimCause.Installation),
        };

        // ── Monthly: rolls received vs installations (and meters) ──
        var months = new List<string>();
        for (var m = new DateOnly(from.Year, from.Month, 1); m <= to; m = m.AddMonths(1)) months.Add(Month(m));
        var monthly = months.Select(m => new
        {
            month = m,
            rollsReceived = received.Count(r => Month(r.ReceivedAt) == m),
            installations = warranties.Count(w => Month(w.Installed) == m),
            meters = Math.Round(warranties.Where(w => Month(w.Installed) == m).Sum(w => w.UsedLengthM ?? 0), 2),
        }).ToList();

        // ── Roll life cycle: where rolls drop out (each step counted by roll id) ──
        var funnelRolls = stockRolls.Select(r => r.Id).ToHashSet();
        var activeRolls = allWarranties.Where(w => w.RollId != null && w.Status == WarrantyStatus.Active).Select(w => w.RollId!).ToHashSet();
        var anyUsed = allWarranties.Where(w => w.RollId != null).Select(w => w.RollId!).ToHashSet();
        var funnel = new[]
        {
            new { step = "received", count = funnelRolls.Count },
            new { step = "cardIssued", count = funnelRolls.Count(labelsByRoll.ContainsKey) },
            new { step = "handedOver", count = funnelRolls.Count(id => labelsByRoll.TryGetValue(id, out var l) && l.Any(x => x.HolderPhone != null || x.ActivatedAt != null)) },
            new { step = "installed", count = funnelRolls.Count(anyUsed.Contains) },
            new { step = "activeWarranty", count = funnelRolls.Count(activeRolls.Contains) },
        };

        // ── By product model, vehicle make, usage per vehicle ──
        var brand = products.ToDictionary(p => p.Code, p => p.Name);
        var byModel = warranties.GroupBy(w => ModelOf(w.RollId) ?? "—").Select(g => new
        {
            model = g.Key, brand = brand.GetValueOrDefault(g.Key),
            installations = g.Count(), meters = Math.Round(g.Sum(w => w.UsedLengthM ?? 0), 2),
            rolls = g.Where(w => w.RollId != null).Select(w => w.RollId).Distinct().Count(),
        }).OrderByDescending(x => x.installations).ToList();
        var byMake = warranties.GroupBy(w => string.IsNullOrWhiteSpace(w.Make) ? "—" : w.Make.Trim().ToUpperInvariant())
            .Select(g => new { make = g.Key, installations = g.Count() }).OrderByDescending(x => x.installations).Take(12).ToList();
        (string Key, decimal Max)[] bands = [("<2", 2), ("2–4", 4), ("4–6", 6), ("6–10", 10), ("10+", decimal.MaxValue)];
        var usage = bands.Select((b, i) => new
        {
            band = b.Key,
            vehicles = warranties.Count(w => w.UsedLengthM is { } m && m > 0 && m < b.Max && (i == 0 || m >= bands[i - 1].Max)),
        }).ToList();

        // ── Installers: ranking by score (approved +, sent back −, returns −) ──
        var claimsByCode = claims.GroupBy(c => c.WarrantyCode).ToDictionary(g => g.Key, g => g.ToList());
        var installers = warranties.Where(w => w.InstallerPhone != null).GroupBy(w => w.InstallerPhone!).Select(g =>
        {
            partnerByPhone.TryGetValue(g.Key, out var p);
            var mine = g.SelectMany(w => claimsByCode.GetValueOrDefault(w.Code) ?? []).ToList();
            var approved = g.Count(w => w.Status == WarrantyStatus.Active);
            var rejected = g.Count(w => w.Status == WarrantyStatus.Rejected);
            var returns = mine.Count(c => c.Decision == ClaimDecision.Accepted && c.Cause == ClaimCause.Installation);
            var score = InstallerScoring.Score(approved, rejected, returns);
            var name = p?.ShopName ?? string.Join(" ", new[] { p?.FirstName, p?.LastName }.Where(x => !string.IsNullOrWhiteSpace(x)));
            return new
            {
                phone = g.Key, name = string.IsNullOrWhiteSpace(name) ? g.First().Installer : name,
                city = p?.City, country = p?.Country,
                installations = g.Count(), approved, rejected, pending = g.Count(w => w.Status == WarrantyStatus.Pending),
                claims = mine.Count, returns,
                meters = Math.Round(g.Sum(w => w.UsedLengthM ?? 0), 2),
                rolls = g.Where(w => w.RollId != null).Select(w => w.RollId).Distinct().Count(),
                last30 = allWarranties.Count(w => w.InstallerPhone == g.Key && w.CreatedAt >= since30),
                approvalRate = g.Count() == 0 ? 0 : Math.Round(100.0 * approved / g.Count(), 1),
                complaintRate = g.Count() == 0 ? 0 : Math.Round(100.0 * mine.Count / g.Count(), 1),
                score, tier = InstallerScoring.Tier(score),
            };
        }).OrderByDescending(x => x.score).ThenByDescending(x => x.installations).ToList();

        // ── Geography: installations by country and by the installer's city ──
        var byCountry = warranties.GroupBy(w => CountryOf(w.Country, w.InstallerPhone)).Select(g => new
        {
            country = g.Key, installations = g.Count(),
            installers = g.Where(w => w.InstallerPhone != null).Select(w => w.InstallerPhone).Distinct().Count(),
            meters = Math.Round(g.Sum(w => w.UsedLengthM ?? 0), 2),
        }).OrderByDescending(x => x.installations).ToList();
        var byCity = warranties.Where(w => w.InstallerPhone != null).GroupBy(w =>
                partnerByPhone.TryGetValue(w.InstallerPhone!, out var p) && !string.IsNullOrWhiteSpace(p.City) ? p.City.Trim() : "—")
            .Select(g => new
            {
                city = g.Key, installations = g.Count(),
                installers = g.Select(w => w.InstallerPhone).Distinct().Count(),
                meters = Math.Round(g.Sum(w => w.UsedLengthM ?? 0), 2),
            }).OrderByDescending(x => x.installations).Take(20).ToList();

        // ── Smart alerts ──
        var alerts = new List<object>();
        foreach (var i in installers.Where(i => i.returns >= 2 || (i.installations >= 5 && i.complaintRate >= 20)))
            alerts.Add(new { kind = "installerComplaints", subject = i.name, value = i.complaintRate });
        var pendingOld = allWarranties.Count(w => w.Status == WarrantyStatus.Pending && w.CreatedAt < now.AddDays(-3));
        if (pendingOld > 0) alerts.Add(new { kind = "pendingReview", subject = "", value = (double)pendingOld });
        foreach (var p in products)
        {
            var left = rolls.Count(r => r.ModelCode == p.Code && r.Status == RollStatus.InStock && !anyUsed.Contains(r.Id));
            var sold = rolls.Count(r => r.ModelCode == p.Code);
            if (sold > 0 && left <= 2) alerts.Add(new { kind = "lowStock", subject = $"{p.Code} · {p.Name}", value = (double)left });
        }
        var idleRolls = labels.Count(l => l.HolderPhone != null && l.ActivatedAt == null);
        var lastMonths = monthly.TakeLast(2).ToList();
        if (lastMonths.Count == 2 && lastMonths[0].installations >= 5 && lastMonths[1].installations < lastMonths[0].installations * 0.8)
            alerts.Add(new { kind = "installDrop", subject = lastMonths[1].month, value = Math.Round(100 - 100.0 * lastMonths[1].installations / lastMonths[0].installations, 0) });

        return Ok(new
        {
            range = new { from, to },
            kpis, monthly, funnel, byModel, byMake, usage, installers, byCountry, byCity, alerts, idleRolls,
            rules = InstallerScoring.Rules,
            options = new
            {
                countries = allWarranties.Select(w => CountryOf(w.Country, w.InstallerPhone)).Where(c => c != "—").Distinct().OrderBy(c => c).ToList(),
                models = products.OrderBy(p => p.Code).Select(p => new { code = p.Code, brand = p.Name }).ToList(),
                installers = allWarranties.Where(w => w.InstallerPhone != null).GroupBy(w => w.InstallerPhone!)
                    .Select(g => new { phone = g.Key, name = partnerByPhone.TryGetValue(g.Key, out var p) && !string.IsNullOrWhiteSpace(p.ShopName) ? p.ShopName : g.First().Installer })
                    .OrderBy(x => x.name).ToList(),
            },
        });
    }
}
