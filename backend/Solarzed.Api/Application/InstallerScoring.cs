using Solarzed.Api.Domain;

namespace Solarzed.Api.Application;

/// <summary>
/// Installer score used for the ranking in admin «آمار» and shown to the installer in their panel.
/// Approved installations earn points; installations sent back by the counter and returns (مرجوعی: a customer claim the
/// counter accepted with the installation as the cause) cost points. Claims caused by the film, the vehicle or outside
/// damage never count against the installer.
/// </summary>
public static class InstallerScoring
{
    public const int PerApproved = 10;
    public const int PerRejected = -5;
    public const int PerReturn = -20;

    public static int Score(int approved, int rejected, int returns) =>
        Math.Max(0, approved * PerApproved + rejected * PerRejected + returns * PerReturn);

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
    /// Weights of the admin ranking's performance index (0–100). Customer satisfaction is not recorded yet, so its weight is
    /// left out and the others are scaled to 100% until a satisfaction survey exists.
    /// </summary>
    public static readonly (string Key, int Weight)[] Weights =
        [("volume", 30), ("satisfaction", 25), ("quality", 20), ("registration", 15), ("activity", 10)];

    /// <summary>
    /// Performance index for the admin ranking: approved installations against the busiest installer in the same view (volume),
    /// installations without an accepted installation return (quality), approved ÷ decided registrations (registration) and
    /// months with an installation among the last 12 months of the range (activity). A part without data is skipped, not zeroed.
    /// </summary>
    public static (double Index, Dictionary<string, double?> Parts) Performance(int approved, int maxApproved, int installations,
        int rejected, int returns, int activeMonths, int months)
    {
        var parts = new Dictionary<string, double?>
        {
            ["volume"] = maxApproved == 0 ? 0 : 100.0 * approved / maxApproved,
            ["satisfaction"] = null,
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
        tiers = new { silver = 100, gold = 300, platinum = 600, diamond = 1000 },
        weights = Weights.ToDictionary(w => w.Key, w => w.Weight) };
}
