using Solarzed.Api.Domain;

namespace Solarzed.Api.Application;

/// <summary>
/// Installer score used for the ranking in admin «آمار» and shown to the installer in their panel.
/// Approved installations, purchased rolls, months with an approved installation and good customer ratings earn points; installations sent back by the counter
/// (more if left unfixed), late registrations, low ratings and returns (مرجوعی: a customer claim the
/// counter accepted with the installation as the cause) cost points. Claims caused by the film, the vehicle or outside
/// damage never count against the installer.
/// </summary>
public static class InstallerScoring
{
    public const int PerApproved = 10;
    public const int PerRejected = -5;
    public const int PerReturn = -20;

    /// <summary>Sent back and still not fixed (new photos) <see cref="UnfixedDays"/> days after the counter's decision: on top of <see cref="PerRejected"/>.</summary>
    public const int PerUnfixed = -5;
    public const int UnfixedDays = 14;

    /// <summary>Registered more than <see cref="LateDays"/> days after the installation date (the warranty should be filed on the day of the job).</summary>
    public const int PerLate = -3;
    public const int LateDays = 7;

    public static bool IsLate(DateOnly installed, DateTime createdAtUtc) =>
        DateOnly.FromDateTime(IranTime.FromUtc(createdAtUtc)).DayNumber - installed.DayNumber > LateDays;

    public static bool IsUnfixed(WarrantyStatus status, DateTime? reviewedAtUtc) =>
        status == WarrantyStatus.Rejected && reviewedAtUtc is { } at && (DateTime.UtcNow - at).TotalDays > UnfixedDays;

    /// <summary>
    /// Points one registration earns or costs on its own (no rolls or active months): approved +, sent back −,
    /// left unfixed −, registered late −, and the owner's rating.
    /// </summary>
    public static int RowPoints(WarrantyStatus status, DateOnly installed, DateTime createdAtUtc, DateTime? reviewedAtUtc, int? rating) =>
        (status == WarrantyStatus.Active ? PerApproved : status == WarrantyStatus.Rejected ? PerRejected : 0)
        + (IsUnfixed(status, reviewedAtUtc) ? PerUnfixed : 0)
        + (IsLate(installed, createdAtUtc) ? PerLate : 0)
        + (status == WarrantyStatus.Active && rating is { } r ? RatingPoints(r) : 0);

    /// <summary>Per roll bought: rolls transferred to the installer that they still hold (a roll sent on or back doesn't count).</summary>
    public const int PerRoll = 5;
    /// <summary>Per calendar month with at least one approved installation (regular trade).</summary>
    public const int PerActiveMonth = 10;

    /// <summary>Points for one owner rating (1–5 stars).</summary>
    public static int RatingPoints(int stars) => stars switch { >= 5 => 5, 4 => 2, 3 => 0, 2 => -5, _ => -10 };

    public static int Score(int approved, int rejected, int returns, int rolls = 0, int activeMonths = 0, int ratingPoints = 0, int unfixed = 0, int late = 0) =>
        Math.Max(0, approved * PerApproved + rejected * PerRejected + returns * PerReturn
            + rolls * PerRoll + activeMonths * PerActiveMonth + ratingPoints + unfixed * PerUnfixed + late * PerLate);

    /// <summary>Bronze → Silver → Gold → Platinum → Diamond.</summary>
    public static string Tier(int score) => score switch
    {
        >= 1000 => "diamond",
        >= 600 => "platinum",
        >= 300 => "gold",
        >= 100 => "silver",
        _ => "bronze",
    };

    /// <summary>A return counts against the installer once the counter accepts the claim with the installation as its cause.</summary>
    public static bool IsReturn(WarrantyClaim c) => c.Decision == ClaimDecision.Accepted && c.Cause == ClaimCause.Installation;

    /// <summary>
    /// Weights of the admin ranking's performance index (0–100). Without any owner rating the satisfaction weight is
    /// left out and the others are scaled to 100%.
    /// </summary>
    public static readonly (string Key, int Weight)[] Weights =
        [("volume", 30), ("satisfaction", 25), ("quality", 20), ("registration", 15), ("activity", 10)];

    /// <summary>
    /// Performance index for the admin ranking: approved installations against the busiest installer in the same view (volume),
    /// installations without an accepted installation return (quality), approved ÷ decided registrations (registration) and
    /// months with an installation among the last 12 months of the range (activity). A part without data is skipped, not zeroed.
    /// </summary>
    public static (double Index, Dictionary<string, double?> Parts) Performance(int approved, int maxApproved, int installations,
        int rejected, int returns, int activeMonths, int months, double? averageStars = null)
    {
        var parts = new Dictionary<string, double?>
        {
            ["volume"] = maxApproved == 0 ? 0 : 100.0 * approved / maxApproved,
            ["satisfaction"] = averageStars is { } stars ? 25.0 * (stars - 1) : null,
            ["quality"] = installations == 0 ? null : 100.0 * (1 - Math.Min(1.0, (double)returns / installations)),
            ["registration"] = approved + rejected == 0 ? null : 100.0 * approved / (approved + rejected),
            ["activity"] = months == 0 ? null : 100.0 * Math.Min(activeMonths, Math.Min(months, 12)) / Math.Min(months, 12),
        };
        if (installations == 0) return (0, parts.ToDictionary(p => p.Key, p => p.Value is null ? null : (double?)0));
        var used = Weights.Where(w => parts[w.Key] is not null).ToList();
        var index = used.Sum(w => parts[w.Key]!.Value * w.Weight) / used.Sum(w => w.Weight);
        return (Math.Round(index, 1), parts.ToDictionary(p => p.Key, p => p.Value is { } v ? Math.Round(v, 1) : (double?)null));
    }

    public static object Rules => new { perApproved = PerApproved, perRejected = PerRejected, perReturn = PerReturn,
        perRoll = PerRoll, perUnfixed = PerUnfixed, unfixedDays = UnfixedDays, perLate = PerLate, lateDays = LateDays, perActiveMonth = PerActiveMonth, ratings = Enumerable.Range(1, 5).ToDictionary(s => s.ToString(), RatingPoints),
        tiers = new { silver = 100, gold = 300, platinum = 600, diamond = 1000 },
        weights = Weights.ToDictionary(w => w.Key, w => w.Weight) };
}
