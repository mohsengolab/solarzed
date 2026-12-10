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
        public DateOnly? CompareFrom { get; set; }
        public DateOnly? CompareTo { get; set; }
        public string? Country { get; set; }
        public string? City { get; set; }
        public string? Model { get; set; }
        public string? Installer { get; set; }
        public string? Distributor { get; set; }
        public string? Batch { get; set; }
        public string? Type { get; set; }
        public string? Status { get; set; }
        public string? Make { get; set; }
        public string? VehicleModel { get; set; }
        public string? Search { get; set; }
    }

    static string Month(DateTime d) => $"{d:yyyy-MM}";
    static string Month(DateOnly d) => $"{d:yyyy-MM}";
    static HashSet<string> Selections(string? value) => (value ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToHashSet(StringComparer.OrdinalIgnoreCase);
    static bool Has(HashSet<string> selected, string? value) => selected.Count == 0 || (value != null && selected.Contains(value));
    static double Rate(int part, int total) => total == 0 ? 0 : Math.Round(100.0 * part / total, 1);

    // The overview page is this dashboard; the charts live under «گزارش‌ها». Any of the three pages may read it.
    [HttpGet, Perm("stats.view", "overview.view", "reports.view")]
    public async Task<IActionResult> Get([FromQuery] StatsFilter f, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var today = DateOnly.FromDateTime(IranTime.FromUtc(now));
        // Without a range: the last 12 months.
        var to = f.To ?? today;
        if (to.Year < 1900 || to.Year > 9998) return BadRequest(new { error = "تاریخ پایان معتبر نیست." });
        var from = f.From ?? new DateOnly(to.Year, to.Month, 1).AddMonths(-11);
        if (from > to || from.Year < 1900 || to.DayNumber - from.DayNumber > 3660)
            return BadRequest(new { error = "بازه گزارش معتبر نیست؛ شروع باید پیش از پایان و بازه حداکثر ۱۰ سال باشد." });
        if (f.CompareFrom.HasValue != f.CompareTo.HasValue) return BadRequest(new { error = "هر دو تاریخ دوره مقایسه را مشخص کنید." });
        var compareTo = f.CompareTo ?? from.AddDays(-1);
        var compareFrom = f.CompareFrom ?? compareTo.AddDays(-(to.DayNumber - from.DayNumber));
        if (compareFrom > compareTo || compareFrom.Year < 1800 || compareTo.Year > 9998 || compareTo.DayNumber - compareFrom.DayNumber > 3660)
            return BadRequest(new { error = "بازه مقایسه معتبر نیست (حداکثر ۱۰ سال)." });
        var fromTime = from.ToDateTime(TimeOnly.MinValue);
        var toTime = to.AddDays(1).ToDateTime(TimeOnly.MinValue);
        var models = Selections(f.Model); var countries = Selections(f.Country); var cities = Selections(f.City);
        var installerPhonesFilter = Selections(f.Installer); var distributorsFilter = Selections(f.Distributor);
        var batches = Selections(f.Batch); var types = Selections(f.Type); var statuses = Selections(f.Status);
        var makes = Selections(f.Make); var vehicles = Selections(f.VehicleModel); var search = f.Search?.Trim();

        // ── Source rows (small tables; aggregated in memory) ──
        var products = await db.Products.AsNoTracking().Select(p => new { p.Code, p.Name }).ToListAsync(ct);
        var rolls = await db.Rolls.AsNoTracking()
            .Select(r => new { r.Id, r.RollNo, r.ModelCode, r.Batch, r.Type, r.Status, r.ReceivedAt, r.LengthM, r.HolderUserId }).ToListAsync(ct);
        var rollById = rolls.ToDictionary(r => r.Id);
        var rollModel = rolls.ToDictionary(r => r.Id, r => r.ModelCode);
        var allWarranties = await db.WarrantyRegistrations.AsNoTracking()
            .Select(w => new { w.Code, w.RollId, w.Type, w.Status, w.Installed, w.CreatedAt, w.Make, w.Model, w.Phone, w.UsedLengthM, w.Country, w.InstallerPhone, w.Installer, w.Vin, w.Rating, w.ReviewedAt })
            .ToListAsync(ct);
        var partners = await db.PortalUsers.AsNoTracking().Where(u => u.Phone != null)
            .Select(u => new { u.Id, Phone = u.Phone!, u.Partner, u.Active, u.ShopName, u.FirstName, u.LastName, u.City, u.Country, u.PartnerReviewedAt, u.Address, u.CreatedAt, u.Latitude, u.Longitude })
            .ToListAsync(ct);
        var partnerByPhone = partners.GroupBy(p => p.Phone).ToDictionary(g => g.Key, g => g.First());
        var claims = await db.WarrantyClaims.AsNoTracking()
            .Select(c => new { c.WarrantyCode, c.Stage, c.Decision, c.Cause, c.CreatedAt }).ToListAsync(ct);
        var labels = await db.BoxLabels.AsNoTracking().Where(b => b.RollId != null)
            .Select(b => new { b.Id, RollId = b.RollId!, b.Holder, b.HolderPhone, b.HeldSince, b.CreatedAt, b.ActivatedAt, b.RemainingLengthM }).ToListAsync(ct);
        // Hand-overs to a mobile (representative / installer). "ACT-" rows only mark the first activation, not a delivery.
        var labelRoll = labels.ToDictionary(l => l.Id, l => l.RollId);
        var handOvers = (await db.BoxTransfers.AsNoTracking().Where(t => t.ToPhone != null && !t.BatchId.StartsWith("ACT-"))
                .Select(t => new { t.LabelId, ToPhone = t.ToPhone!, t.ToHolder, t.BatchId, t.FromHolder, t.FromPhone, t.At }).ToListAsync(ct))
            .Where(t => labelRoll.ContainsKey(t.LabelId)).Select(t => new { RollId = labelRoll[t.LabelId], t.ToPhone, t.ToHolder, t.BatchId, t.FromHolder, t.FromPhone, t.At })
            .ToList();

        string? ModelOf(string? rollId) => rollId != null && rollModel.TryGetValue(rollId, out var m) ? m : null;
        string CountryOf(string? warrantyCountry, string? phone) =>
            !string.IsNullOrWhiteSpace(warrantyCountry) ? warrantyCountry.Trim()
            : phone != null && partnerByPhone.TryGetValue(phone, out var p) && !string.IsNullOrWhiteSpace(p.Country) ? p.Country.Trim() : "—";

        string CityOf(string? phone) => phone != null && partnerByPhone.TryGetValue(phone, out var p) && !string.IsNullOrWhiteSpace(p.City) ? p.City.Trim() : "—";
        string NameOf(string phone) => partnerByPhone.TryGetValue(phone, out var p) ? p.ShopName ?? string.Join(" ", new[] { p.FirstName, p.LastName }.Where(x => !string.IsNullOrWhiteSpace(x))) : phone;
        bool Place(string? country, string? phone) => Has(countries, CountryOf(country, phone)) && Has(cities, CityOf(phone));
        bool RollMatches(string? id) => id != null && rollById.TryGetValue(id, out var r)
            ? Has(models, r.ModelCode) && Has(batches, r.Batch) && Has(types, r.Type.ToString()) && (string.IsNullOrEmpty(search) || new[] { r.Id, r.RollNo, r.ModelCode, r.Batch }.Any(x => x?.Contains(search, StringComparison.OrdinalIgnoreCase) == true))
            : models.Count + batches.Count == 0 && string.IsNullOrEmpty(search);
        bool InRange(DateTime at, DateOnly a, DateOnly b) => DateOnly.FromDateTime(at) >= a && DateOnly.FromDateTime(at) <= b;
        var scoped = allWarranties.Where(w => RollMatches(w.RollId) && Has(types, w.Type.ToString()) && Place(w.Country, w.InstallerPhone)
            && Has(installerPhonesFilter, w.InstallerPhone) && Has(statuses, w.Status.ToString()) && Has(makes, w.Make) && Has(vehicles, w.Model)
            && (distributorsFilter.Count == 0 || handOvers.Any(t => t.RollId == w.RollId && (distributorsFilter.Contains(t.ToPhone) || t.FromPhone != null && distributorsFilter.Contains(t.FromPhone)) && DateOnly.FromDateTime(t.At) <= w.Installed))).ToList();
        var warranties = scoped.Where(w => w.Installed >= from && w.Installed <= to).ToList();
        var matchingTransfers = handOvers.Where(t => RollMatches(t.RollId) && Place(null, t.ToPhone) && Has(installerPhonesFilter, t.ToPhone)
            && (distributorsFilter.Count == 0 || distributorsFilter.Contains(t.ToPhone) || t.FromPhone != null && distributorsFilter.Contains(t.FromPhone))).ToList();
        var deliveries = matchingTransfers.Where(t => InRange(t.At, from, to)).ToList();
        var labelsByRoll = labels.GroupBy(l => l.RollId).ToDictionary(g => g.Key, g => g.OrderByDescending(x => x.CreatedAt).ToList());
        // Roll.HolderUserId references an internal AdminUser, never a PortalUser or distributor.
        string? HolderPhone(string id) => labelsByRoll.TryGetValue(id, out var ls) ? ls[0].HolderPhone : null;
        var relatedIds = scoped.Where(w => w.RollId != null).Select(w => w.RollId!).Concat(matchingTransfers.Select(t => t.RollId)).ToHashSet();
        var stockRolls = rolls.Where(r => RollMatches(r.Id) && (countries.Count + cities.Count + installerPhonesFilter.Count + distributorsFilter.Count == 0
            || relatedIds.Contains(r.Id) || Place(null, HolderPhone(r.Id)) && Has(installerPhonesFilter, HolderPhone(r.Id)) && Has(distributorsFilter, HolderPhone(r.Id)))).ToList();
        // Location-scoped inventory uses the current holder, not a country the roll passed through in the past.
        var currentRolls = rolls.Where(r => RollMatches(r.Id) && (countries.Count + cities.Count + installerPhonesFilter.Count + distributorsFilter.Count == 0
            || Place(null, HolderPhone(r.Id)) && Has(installerPhonesFilter, HolderPhone(r.Id)) && Has(distributorsFilter, HolderPhone(r.Id)))).ToList();
        var received = stockRolls.Where(r => r.ReceivedAt >= fromTime && r.ReceivedAt < toTime).ToList();
        var codes = warranties.Select(w => w.Code).ToHashSet();
        var periodClaims = claims.Where(c => codes.Contains(c.WarrantyCode)).ToList();

        // ── KPIs ──
        var meters = warranties.Sum(w => w.UsedLengthM ?? 0);
        var metered = warranties.Count(w => w.UsedLengthM is > 0);
        var active = warranties.Count(w => w.Status == WarrantyStatus.Active);
        var installerPhones = warranties.Where(w => w.InstallerPhone != null).Select(w => w.InstallerPhone!).ToHashSet();
        var since30 = to.AddDays(-29);
        var approvedPartners = partners.Where(p => p.Partner == PartnerStatus.Approved && Place(p.Country, p.Phone) && Has(installerPhonesFilter, p.Phone)
            && (models.Count + batches.Count + types.Count + distributorsFilter.Count == 0 && string.IsNullOrEmpty(search) || scoped.Any(w => w.InstallerPhone == p.Phone) || stockRolls.Any(r => HolderPhone(r.Id) == p.Phone))).ToList();
        var rollsUsed = warranties.Where(w => w.RollId != null).Select(w => w.RollId!).ToHashSet();
        var anyUsed = allWarranties.Where(w => w.RollId != null).Select(w => w.RollId!).ToHashSet();
        bool InStock(string id) => rollById[id].Status == RollStatus.InStock && rollById[id].HolderUserId == null && HolderPhone(id) == null && !anyUsed.Contains(id)
            && !(labelsByRoll.TryGetValue(id, out var ls) && (ls[0].Holder != null || ls[0].ActivatedAt != null));
        bool WithPartner(string id) => rollById[id].Status is not (RollStatus.Void or RollStatus.Consumed) && HolderPhone(id) != null && !anyUsed.Contains(id)
            && !(labelsByRoll.TryGetValue(id, out var ls) && ls[0].ActivatedAt != null);
        decimal? Remaining(string id) => rollById[id].Status == RollStatus.Consumed ? 0
            : labelsByRoll.TryGetValue(id, out var ls) && ls[0].RemainingLengthM is { } left ? left : !anyUsed.Contains(id) ? rollById[id].LengthM : null;
        var deliveredIds = deliveries.Select(t => t.RollId).ToHashSet();
        var convertedIds = deliveredIds.Where(id => warranties.Any(w => w.RollId == id && deliveries.Any(t => t.RollId == id && DateOnly.FromDateTime(t.At) <= w.Installed))).ToHashSet();
        var kpis = new
        {
            rollsReceived = received.Count,
            rollsDelivered = deliveredIds.Count, deliveryOrders = deliveries.Select(t => t.BatchId).Distinct().Count(), transferEvents = deliveries.Count,
            pendingInstallation = deliveredIds.Count - convertedIds.Count, installationRate = Rate(convertedIds.Count, deliveredIds.Count),
            rollsInStock = currentRolls.Count(r => InStock(r.Id)), rollsWithPartners = currentRolls.Count(r => WithPartner(r.Id)),
            rollsUsed = rollsUsed.Count,
            installations = warranties.Count,
            activeWarranties = active,
            pendingWarranties = warranties.Count(w => w.Status == WarrantyStatus.Pending),
            rejectedWarranties = warranties.Count(w => w.Status == WarrantyStatus.Rejected),
            activationRate = warranties.Count == 0 ? 0 : Math.Round(100.0 * active / warranties.Count, 1),
            installers = approvedPartners.Count(p => DateOnly.FromDateTime(p.CreatedAt) <= to),
            activeInstallers = warranties.Where(w => w.InstallerPhone != null && w.Installed >= since30).Select(w => w.InstallerPhone).Distinct().Count(),
            distributors = deliveries.Where(t => !(partnerByPhone.TryGetValue(t.ToPhone, out var p) && p.Partner == PartnerStatus.Approved)).Select(t => t.ToPhone).Distinct().Count(),
            metersUsed = Math.Round(meters, 2),
            avgMetersPerVehicle = metered == 0 ? 0 : Math.Round(meters / metered, 2),
            vehiclesPerRoll = rollsUsed.Count == 0 ? 0 : Math.Round((double)warranties.Count(w => w.RollId != null) / rollsUsed.Count, 2),
            avgInstallsPerInstaller = installerPhones.Count == 0 ? 0 : Math.Round((double)warranties.Count(w => w.InstallerPhone != null) / installerPhones.Count, 1),
            avgRollsPerInstaller = installerPhones.Count == 0 ? 0 : Math.Round((double)warranties.Where(w => w.InstallerPhone != null && w.RollId != null).Select(w => new { w.InstallerPhone, w.RollId }).Distinct().Count() / installerPhones.Count, 1),
            customers = warranties.Select(w => w.Phone).Distinct().Count(),
            newCustomers = warranties.Select(w => w.Phone).Distinct().Count(phone => !allWarranties.Any(w => w.Phone == phone && w.Installed < from)),
            complaintRate = Rate(periodClaims.Select(c => c.WarrantyCode).Distinct().Count(), warranties.Count),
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
            rollsDelivered = deliveries.Where(t => Month(t.At) == m).Select(t => t.RollId).Distinct().Count(),
            rollsUsed = warranties.Where(w => Month(w.Installed) == m && w.RollId != null).Select(w => w.RollId).Distinct().Count(),
            activeWarranties = warranties.Count(w => Month(w.Installed) == m && w.Status == WarrantyStatus.Active),
            installations = warranties.Count(w => Month(w.Installed) == m),
            meters = Math.Round(warranties.Where(w => Month(w.Installed) == m).Sum(w => w.UsedLengthM ?? 0), 2),
        }).ToList();

        // ── Roll life cycle: where rolls drop out (each step counted by roll id) ──
        var funnelRolls = received.Select(r => r.Id).ToHashSet();
        var cohortLabels = labels.Where(l => funnelRolls.Contains(l.RollId) && l.CreatedAt >= rollById[l.RollId].ReceivedAt && DateOnly.FromDateTime(l.CreatedAt) <= to).ToList();
        var cardIds = cohortLabels.Select(l => l.RollId).ToHashSet();
        var cohortHandovers = handOvers.Where(t => cardIds.Contains(t.RollId) && cohortLabels.Any(l => l.RollId == t.RollId && l.CreatedAt <= t.At) && DateOnly.FromDateTime(t.At) <= to).ToList();
        var handIds = cohortHandovers.Select(t => t.RollId).ToHashSet();
        var installerDeliveries = cohortHandovers.Where(t => partnerByPhone.TryGetValue(t.ToPhone, out var p) && p.Partner == PartnerStatus.Approved).ToList();
        var installerIds = installerDeliveries.Select(t => t.RollId).ToHashSet();
        var usedIds = scoped.Where(w => w.RollId != null && installerIds.Contains(w.RollId) && w.Installed <= to
            && installerDeliveries.Any(t => t.RollId == w.RollId && DateOnly.FromDateTime(t.At) <= w.Installed)).Select(w => w.RollId!).ToHashSet();
        var activeRolls = scoped.Where(w => w.RollId != null && usedIds.Contains(w.RollId) && w.Status == WarrantyStatus.Active && w.Installed <= to).Select(w => w.RollId!).ToHashSet();
        var funnel = new[]
        {
            new { step = "received", count = funnelRolls.Count },
            new { step = "cardIssued", count = cardIds.Count },
            new { step = "handedOver", count = handIds.Count },
            new { step = "installerReceived", count = installerIds.Count },
            new { step = "installed", count = usedIds.Count },
            new { step = "activeWarranty", count = activeRolls.Count },
        };

        // ── By product model, vehicle make, usage per vehicle ──
        var brand = products.ToDictionary(p => p.Code, p => p.Name);
        var byModel = stockRolls.Select(r => r.ModelCode).Concat(warranties.Select(w => ModelOf(w.RollId) ?? "—")).Distinct().Select(model =>
        {
            var ws = warranties.Where(w => (ModelOf(w.RollId) ?? "—") == model).ToList();
            var rs = currentRolls.Where(r => r.ModelCode == model).ToList();
            return new { model, brand = brand.GetValueOrDefault(model), installations = ws.Count, meters = Math.Round(ws.Sum(w => w.UsedLengthM ?? 0), 2),
                rolls = ws.Where(w => w.RollId != null).Select(w => w.RollId).Distinct().Count(),
                delivered = deliveries.Where(t => ModelOf(t.RollId) == model).Select(t => t.RollId).Distinct().Count(),
                inStock = rs.Count(r => InStock(r.Id)), withPartners = rs.Count(r => WithPartner(r.Id)),
                remainingMeters = Math.Round(rs.Where(r => r.Status != RollStatus.Void).Sum(r => Remaining(r.Id) ?? 0), 2),
                unknownLengths = rs.Count(r => r.Status != RollStatus.Void && Remaining(r.Id) == null) };
        }).OrderByDescending(x => x.installations).ThenByDescending(x => x.delivered).ToList();
        var byMake = warranties.GroupBy(w => string.IsNullOrWhiteSpace(w.Make) ? "—" : w.Make.Trim().ToUpperInvariant())
            .Select(g => new { make = g.Key, installations = g.Count() }).OrderByDescending(x => x.installations).ToList();
        var byVehicle = warranties.GroupBy(w => new { w.Make, w.Model }).Select(g => new { make = g.Key.Make, model = g.Key.Model, installations = g.Count(), meters = Math.Round(g.Sum(w => w.UsedLengthM ?? 0), 2) }).OrderByDescending(x => x.installations).ToList();
        (string Key, decimal Max)[] bands = [("کمتر از ۵ متر", 5), ("۵ تا کمتر از ۱۰ متر", 10), ("۱۰ تا کمتر از ۱۵ متر", 15), ("۱۵ تا کمتر از ۲۰ متر", 20), ("۲۰ متر و بیشتر", decimal.MaxValue)];
        var usage = bands.Select((b, i) => new
        {
            band = b.Key,
            vehicles = warranties.Count(w => w.UsedLengthM is { } m && m > 0 && m < b.Max && (i == 0 || m >= bands[i - 1].Max)),
        }).ToList();

        // ── Installers: ranking by score (approved +, sent back −, returns −) ──
        var claimsByCode = claims.GroupBy(c => c.WarrantyCode).ToDictionary(g => g.Key, g => g.ToList());
        var maxApproved = warranties.Where(w => w.InstallerPhone != null && w.Status == WarrantyStatus.Active).GroupBy(w => w.InstallerPhone).Select(g => g.Count()).DefaultIfEmpty(0).Max();
        var rollsHeld = await db.BoxLabels.Where(b => b.HolderPhone != null).GroupBy(b => b.HolderPhone!).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.Count, ct);
        var recentMonths = months.TakeLast(12).ToHashSet();
        var installers = warranties.Where(w => w.InstallerPhone != null).Select(w => w.InstallerPhone!).Concat(approvedPartners.Select(p => p.Phone)).Distinct().Select(phone =>
        {
            var g = warranties.Where(w => w.InstallerPhone == phone).ToList();
            partnerByPhone.TryGetValue(phone, out var p);
            var mine = g.SelectMany(w => claimsByCode.GetValueOrDefault(w.Code) ?? []).ToList();
            var approved = g.Count(w => w.Status == WarrantyStatus.Active);
            var rejected = g.Count(w => w.Status == WarrantyStatus.Rejected);
            var returns = mine.Count(c => c.Decision == ClaimDecision.Accepted && c.Cause == ClaimCause.Installation);
            var stars = g.Where(w => w.Status == WarrantyStatus.Active && w.Rating != null).Select(w => w.Rating!.Value).ToList();
            var score = InstallerScoring.Score(approved, rejected, returns, rollsHeld.GetValueOrDefault(phone),
                g.Where(w => w.Status == WarrantyStatus.Active).Select(w => Month(w.Installed)).Distinct().Count(), stars.Sum(InstallerScoring.RatingPoints),
                g.Count(w => InstallerScoring.IsUnfixed(w.Status, w.ReviewedAt)), g.Count(w => InstallerScoring.IsLate(w.Installed, w.CreatedAt)));
            var (performance, parts) = InstallerScoring.Performance(approved, maxApproved, g.Count, rejected, returns,
                g.Select(w => Month(w.Installed)).Where(recentMonths.Contains).Distinct().Count(), recentMonths.Count,
                stars.Count == 0 ? null : stars.Average());
            var name = p?.ShopName ?? string.Join(" ", new[] { p?.FirstName, p?.LastName }.Where(x => !string.IsNullOrWhiteSpace(x)));
            return new
            {
                phone, name = string.IsNullOrWhiteSpace(name) ? g.FirstOrDefault()?.Installer ?? phone : name,
                city = p?.City, country = p?.Country, address = p?.Address, joinedAt = p?.CreatedAt,
                status = p == null ? "unknown" : !p.Active ? "inactive" : p.Partner.ToString().ToLowerInvariant(),
                latitude = p?.Latitude, longitude = p?.Longitude, customers = g.Select(w => w.Phone).Distinct().Count(),
                installations = g.Count(), approved, rejected, pending = g.Count(w => w.Status == WarrantyStatus.Pending),
                claims = mine.Count, returns,
                meters = Math.Round(g.Sum(w => w.UsedLengthM ?? 0), 2),
                rolls = g.Where(w => w.RollId != null).Select(w => w.RollId).Distinct().Count(),
                last30 = g.Count(w => w.Installed >= since30),
                approvalRate = g.Count() == 0 ? 0 : Math.Round(100.0 * approved / g.Count(), 1),
                complaintRate = Rate(mine.Select(c => c.WarrantyCode).Distinct().Count(), g.Count),
                score, tier = InstallerScoring.Tier(score), performance, parts,
                monthly = months.Select(m => new { month = m, installations = g.Count(w => Month(w.Installed) == m) }).ToList(),
            };
        }).OrderByDescending(x => x.performance).ThenByDescending(x => x.score).ThenByDescending(x => x.installations).ThenBy(x => x.name).ToList();

        var distributorRows = deliveries.GroupBy(t => t.ToPhone).Select(g =>
        {
            var ids = g.Select(t => t.RollId).ToHashSet();
            return new { phone = g.Key, name = NameOf(g.Key), city = CityOf(g.Key), country = CountryOf(null, g.Key),
                kind = partnerByPhone.TryGetValue(g.Key, out var p) && p.Partner == PartnerStatus.Approved ? "installer" : "distributor",
                rolls = ids.Count, orders = g.Select(t => t.BatchId).Distinct().Count(),
                installations = warranties.Count(w => w.RollId != null && ids.Contains(w.RollId) && g.Any(t => t.RollId == w.RollId && DateOnly.FromDateTime(t.At) <= w.Installed)),
                currentRolls = currentRolls.Count(r => HolderPhone(r.Id) == g.Key && r.Status != RollStatus.Void), lastDelivery = g.Max(t => t.At) };
        }).OrderByDescending(x => x.rolls).ToList();

        var old = scoped.Where(w => w.Installed >= compareFrom && w.Installed <= compareTo).ToList();

        // ── Geography: installations by country and by the installer's city ──
        var byCountry = warranties.Select(w => CountryOf(w.Country, w.InstallerPhone)).Concat(deliveries.Select(t => CountryOf(null, t.ToPhone))).Distinct().Select(country =>
        {
            var g = warranties.Where(w => CountryOf(w.Country, w.InstallerPhone) == country).ToList();
            return new { country, installations = g.Count, installers = g.Where(w => w.InstallerPhone != null).Select(w => w.InstallerPhone).Distinct().Count(),
                meters = Math.Round(g.Sum(w => w.UsedLengthM ?? 0), 2), delivered = deliveries.Where(t => CountryOf(null, t.ToPhone) == country).Select(t => t.RollId).Distinct().Count() };
        }).OrderByDescending(x => x.installations).ToList();
        var byCity = warranties.Select(w => (Country: CountryOf(w.Country, w.InstallerPhone), City: CityOf(w.InstallerPhone)))
            .Concat(deliveries.Select(t => (Country: CountryOf(null, t.ToPhone), City: CityOf(t.ToPhone)))).Distinct().Select(place =>
        {
            var g = warranties.Where(w => CountryOf(w.Country, w.InstallerPhone) == place.Country && CityOf(w.InstallerPhone) == place.City).ToList();
            var here = deliveries.Where(t => CountryOf(null, t.ToPhone) == place.Country && CityOf(t.ToPhone) == place.City).ToList();
            var previous = old.Count(w => CountryOf(w.Country, w.InstallerPhone) == place.Country && CityOf(w.InstallerPhone) == place.City);
            // The map point is the average of the city's partners that saved a location; none saved → table only.
            var spots = partners.Where(p => CountryOf(p.Country, p.Phone) == place.Country && CityOf(p.Phone) == place.City
                && p.Latitude is >= -90 and <= 90 && p.Longitude is >= -180 and <= 180).ToList();
            return new { country = place.Country, city = place.City, installations = g.Count,
                installers = g.Where(w => w.InstallerPhone != null).Select(w => w.InstallerPhone).Distinct().Count(), meters = Math.Round(g.Sum(w => w.UsedLengthM ?? 0), 2),
                delivered = here.Select(t => t.RollId).Distinct().Count(),
                distributors = here.Where(t => !(partnerByPhone.TryGetValue(t.ToPhone, out var p) && p.Partner == PartnerStatus.Approved)).Select(t => t.ToPhone).Distinct().Count(),
                previousInstallations = previous, growth = previous == 0 ? (double?)null : Math.Round(100.0 * (g.Count - previous) / previous, 1),
                latitude = spots.Count == 0 ? null : (double?)spots.Average(p => p.Latitude!.Value), longitude = spots.Count == 0 ? null : (double?)spots.Average(p => p.Longitude!.Value) };
        }).OrderByDescending(x => x.installations).ToList();

        // ── Smart alerts ──
        var alerts = new List<object>();
        foreach (var i in installers.Where(i => i.returns >= 2 || (i.installations >= 5 && i.complaintRate >= 20)))
            alerts.Add(new { kind = "installerComplaints", subject = i.name, value = i.complaintRate });
        var pendingOld = warranties.Count(w => w.Status == WarrantyStatus.Pending && w.CreatedAt < now.AddDays(-3));
        if (pendingOld > 0) alerts.Add(new { kind = "pendingReview", subject = "", value = (double)pendingOld });
        foreach (var p in byModel)
        {
            if (currentRolls.Any(r => r.ModelCode == p.model) && p.inStock <= 2)
                alerts.Add(new { kind = "lowStock", subject = $"{p.model} · {p.brand}", value = (double)p.inStock });
        }
        var delayDate = (to < today ? to : today).AddDays(-30);
        var delayed = deliveries.GroupBy(t => t.RollId).Count(g => DateOnly.FromDateTime(g.Min(t => t.At)) < delayDate && !allWarranties.Any(w => w.RollId == g.Key && w.Installed <= to));
        if (delayed > 0) alerts.Add(new { kind = "delayedInstallation", subject = "", value = (double)delayed });
        var lastComplete = new DateOnly(to.Year, to.Month, 1).AddMonths(-1);
        var previousMonth = lastComplete.AddMonths(-1);
        var previousCount = warranties.Count(w => w.Installed >= previousMonth && w.Installed < lastComplete);
        var lastCount = warranties.Count(w => w.Installed >= lastComplete && w.Installed < lastComplete.AddMonths(1));
        if (from <= previousMonth && previousCount >= 5 && lastCount < previousCount * .8)
            alerts.Add(new { kind = "installDrop", subject = Month(lastComplete), value = Math.Round(100 - 100.0 * lastCount / previousCount) });
        bool InMonth(DateTime at, DateOnly month) => DateOnly.FromDateTime(at) >= month && DateOnly.FromDateTime(at) < month.AddMonths(1);
        if (from <= previousMonth)
        {
            // A model's deliveries (rolls handed over) fell more than 20% between the last two complete months.
            foreach (var model in deliveries.Select(t => ModelOf(t.RollId)).OfType<string>().Distinct())
            {
                int Rolls(DateOnly month) => deliveries.Where(t => ModelOf(t.RollId) == model && InMonth(t.At, month)).Select(t => t.RollId).Distinct().Count();
                int before = Rolls(previousMonth), after = Rolls(lastComplete);
                if (before >= 5 && after < before * .8)
                    alerts.Add(new { kind = "modelDrop", subject = $"{model} · {brand.GetValueOrDefault(model)}", value = Math.Round(100 - 100.0 * after / before) });
            }
            // More installations sent back by the counter (no warranty) in the last complete month than the month before.
            var lastMonth = warranties.Where(w => w.Installed >= lastComplete && w.Installed < lastComplete.AddMonths(1)).ToList();
            var monthBefore = warranties.Where(w => w.Installed >= previousMonth && w.Installed < lastComplete).ToList();
            var lastRejected = lastMonth.Count(w => w.Status == WarrantyStatus.Rejected);
            if (lastMonth.Count >= 5 && monthBefore.Count >= 5 && lastRejected >= 2
                && Rate(lastRejected, lastMonth.Count) - Rate(monthBefore.Count(w => w.Status == WarrantyStatus.Rejected), monthBefore.Count) >= 10)
                alerts.Add(new { kind = "withoutWarranty", subject = Month(lastComplete), value = Rate(lastRejected, lastMonth.Count) });
        }
        // A distributor (non-installer recipient) handled at most half as many hand-overs in the last 30 days as in the 30 before.
        var activityEnd = to < today ? to : today;
        foreach (var phone in matchingTransfers.Select(t => t.ToPhone).Concat(matchingTransfers.Select(t => t.FromPhone).OfType<string>()).Distinct()
            .Where(phone => !(partnerByPhone.TryGetValue(phone, out var p) && p.Partner == PartnerStatus.Approved)))
        {
            int Moves(DateOnly a, DateOnly b) => matchingTransfers.Count(t => (t.ToPhone == phone || t.FromPhone == phone) && InRange(t.At, a, b));
            int recent = Moves(activityEnd.AddDays(-29), activityEnd), earlier = Moves(activityEnd.AddDays(-59), activityEnd.AddDays(-30));
            if (earlier >= 3 && recent <= earlier * .5)
                alerts.Add(new { kind = "distributorDrop", subject = NameOf(phone), value = Math.Round(100 - 100.0 * recent / earlier) });
        }
        // The same VIN registered more than once for the same kind of film (rejected registrations ignored).
        var duplicateVins = allWarranties.Where(w => w.Status != WarrantyStatus.Rejected && !string.IsNullOrWhiteSpace(w.Vin))
            .GroupBy(w => (Vin: w.Vin.Trim().ToUpperInvariant(), w.Type)).Where(g => g.Count() > 1 && g.Any(w => codes.Contains(w.Code))).Count();
        if (duplicateVins > 0) alerts.Add(new { kind = "duplicateVin", subject = "", value = (double)duplicateVins });

        var oldTransfers = matchingTransfers.Where(t => InRange(t.At, compareFrom, compareTo)).ToList();
        var oldRolls = oldTransfers.Select(t => t.RollId).ToHashSet();
        var oldConverted = oldRolls.Count(id => old.Any(w => w.RollId == id && oldTransfers.Any(t => t.RollId == id && DateOnly.FromDateTime(t.At) <= w.Installed)));
        var oldPhones = old.Where(w => w.InstallerPhone != null).Select(w => w.InstallerPhone).Distinct().Count();
        var oldCodes = old.Select(w => w.Code).ToHashSet(); var oldClaims = claims.Where(c => oldCodes.Contains(c.WarrantyCode)).ToList();
        var oldMeters = old.Sum(w => w.UsedLengthM ?? 0); var oldMetered = old.Count(w => w.UsedLengthM is > 0);
        var comparison = new { from = compareFrom, to = compareTo, kpis = new {
            rollsReceived = stockRolls.Count(r => InRange(r.ReceivedAt, compareFrom, compareTo)), rollsDelivered = oldRolls.Count,
            deliveryOrders = oldTransfers.Select(t => t.BatchId).Distinct().Count(), transferEvents = oldTransfers.Count, installations = old.Count,
            rollsUsed = old.Where(w => w.RollId != null).Select(w => w.RollId).Distinct().Count(), activeWarranties = old.Count(w => w.Status == WarrantyStatus.Active),
            pendingWarranties = old.Count(w => w.Status == WarrantyStatus.Pending), rejectedWarranties = old.Count(w => w.Status == WarrantyStatus.Rejected),
            pendingInstallation = oldRolls.Count - oldConverted, installationRate = Rate(oldConverted, oldRolls.Count), activationRate = Rate(old.Count(w => w.Status == WarrantyStatus.Active), old.Count),
            installers = approvedPartners.Count(p => DateOnly.FromDateTime(p.CreatedAt) <= compareTo),
            activeInstallers = old.Where(w => w.InstallerPhone != null && w.Installed >= compareTo.AddDays(-29)).Select(w => w.InstallerPhone).Distinct().Count(),
            distributors = oldTransfers.Where(t => !partnerByPhone.TryGetValue(t.ToPhone, out var p) || p.Partner != PartnerStatus.Approved).Select(t => t.ToPhone).Distinct().Count(),
            metersUsed = Math.Round(oldMeters, 2), avgMetersPerVehicle = oldMetered == 0 ? 0 : Math.Round(oldMeters / oldMetered, 2),
            avgRollsPerInstaller = oldPhones == 0 ? 0 : Math.Round((double)old.Where(w => w.InstallerPhone != null && w.RollId != null).Select(w => new { w.InstallerPhone, w.RollId }).Distinct().Count() / oldPhones, 1),
            avgInstallsPerInstaller = oldPhones == 0 ? 0 : Math.Round((double)old.Count(w => w.InstallerPhone != null) / oldPhones, 1),
            customers = old.Select(w => w.Phone).Distinct().Count(), newCustomers = old.Select(w => w.Phone).Distinct().Count(phone => !allWarranties.Any(w => w.Phone == phone && w.Installed < compareFrom)),
            openClaims = oldClaims.Count(c => c.Stage != ClaimStage.Closed), returns = oldClaims.Count(c => c.Decision == ClaimDecision.Accepted && c.Cause == ClaimCause.Installation),
            complaintRate = Rate(oldClaims.Select(c => c.WarrantyCode).Distinct().Count(), old.Count),
        } };
        var activity = warranties.Select(w => new { kind = "installation", at = w.CreatedAt, subject = $"{w.Make} {w.Model}", detail = w.Installer, reference = w.Code })
            .Concat(deliveries.Select(t => new { kind = "delivery", at = t.At, subject = t.ToHolder ?? NameOf(t.ToPhone), detail = rollById[t.RollId].RollNo ?? t.RollId, reference = t.BatchId }))
            .OrderByDescending(x => x.at).Take(20).ToList();

        return Ok(new
        {
            range = new { from, to },
            generatedAt = now, comparison, kpis, monthly, funnel, byModel, byMake, byVehicle, usage, installers, distributors = distributorRows, byCountry, byCity, alerts, activity,
            inventory = new { partlyUsed = currentRolls.Count(r => r.Status != RollStatus.Void && anyUsed.Contains(r.Id) && Remaining(r.Id) >= RollService.FinishedBelowM),
                heldByStaff = currentRolls.Count(r => r.Status != RollStatus.Void && r.HolderUserId != null),
                voidRolls = currentRolls.Count(r => r.Status == RollStatus.Void), remainingMeters = Math.Round(currentRolls.Where(r => r.Status != RollStatus.Void).Sum(r => Remaining(r.Id) ?? 0), 2),
                unknownLengths = currentRolls.Count(r => r.Status != RollStatus.Void && Remaining(r.Id) == null) },
            dataQuality = new { missingMeters = warranties.Count(w => w.UsedLengthM is not > 0), missingRoll = warranties.Count(w => w.RollId == null || !rollById.ContainsKey(w.RollId)),
                missingInstaller = warranties.Count(w => w.InstallerPhone == null), mappedInstallers = installers.Count(i => i.latitude is >= -90 and <= 90 && i.longitude is >= -180 and <= 180) },
            rules = InstallerScoring.Rules,
            options = new
            {
                countries = allWarranties.Select(w => CountryOf(w.Country, w.InstallerPhone)).Concat(partners.Select(p => CountryOf(p.Country, p.Phone))).Where(c => c != "—").Distinct().OrderBy(c => c).ToList(),
                cities = partners.Where(p => !string.IsNullOrWhiteSpace(p.City)).Select(p => new { country = CountryOf(p.Country, p.Phone), city = p.City!.Trim() }).Distinct().OrderBy(x => x.city).ToList(),
                models = products.OrderBy(p => p.Code).Select(p => new { code = p.Code, brand = p.Name }).ToList(),
                installers = partners.Where(p => p.Partner != PartnerStatus.None).Select(p => p.Phone).Concat(allWarranties.Where(w => w.InstallerPhone != null).Select(w => w.InstallerPhone!)).Distinct()
                    .Select(phone => new { phone, name = string.IsNullOrWhiteSpace(NameOf(phone)) ? phone : NameOf(phone) }).OrderBy(x => x.name).ToList(),
                distributors = handOvers.Select(t => t.ToPhone).Distinct().Select(phone => new { phone, name = NameOf(phone) }).OrderBy(x => x.name).ToList(),
                batches = rolls.Select(r => r.Batch).Distinct().Order().ToList(), makes = allWarranties.Select(w => w.Make).Where(x => !string.IsNullOrWhiteSpace(x)).Distinct().Order().ToList(),
                vehicles = allWarranties.Select(w => new { make = w.Make, model = w.Model }).Distinct().OrderBy(x => x.model).ToList(),
            },
        });
    }
}
