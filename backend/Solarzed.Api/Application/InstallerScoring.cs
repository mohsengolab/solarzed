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

    public static object Rules => new { perApproved = PerApproved, perRejected = PerRejected, perReturn = PerReturn,
        tiers = new { silver = 100, gold = 300, platinum = 600, diamond = 1000 } };
}
