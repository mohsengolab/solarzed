using Solarzed.Api.Application;
using Solarzed.Api.Domain;
using Xunit;

namespace Solarzed.Api.Tests;

public class InstallerScoringTests
{
    [Fact]
    public void Late_registration_counts_after_seven_days()
    {
        var installed = new DateOnly(2026, 11, 1);
        Assert.False(InstallerScoring.IsLate(installed, IranTime.StartUtc(installed.AddDays(7)).AddHours(12)));
        Assert.True(InstallerScoring.IsLate(installed, IranTime.StartUtc(installed.AddDays(8)).AddHours(1)));
    }

    [Fact]
    public void Sent_back_and_left_unfixed_costs_extra()
    {
        Assert.False(InstallerScoring.IsUnfixed(WarrantyStatus.Rejected, DateTime.UtcNow.AddDays(-3)));
        Assert.True(InstallerScoring.IsUnfixed(WarrantyStatus.Rejected, DateTime.UtcNow.AddDays(-20)));
        Assert.False(InstallerScoring.IsUnfixed(WarrantyStatus.Pending, DateTime.UtcNow.AddDays(-20)));
        var installed = new DateOnly(2026, 11, 1);
        var onTime = IranTime.StartUtc(installed).AddHours(10);
        Assert.Equal(-10, InstallerScoring.RowPoints(WarrantyStatus.Rejected, installed, onTime, DateTime.UtcNow.AddDays(-20), null));
        Assert.Equal(10 + 5 - 3, InstallerScoring.RowPoints(WarrantyStatus.Active, installed, onTime.AddDays(10), null, 5));
        Assert.Equal(0, InstallerScoring.Score(0, 1, 0, unfixed: 1, late: 1));
        Assert.Equal(100 - 5 - 3, InstallerScoring.Score(10, 0, 0, unfixed: 1, late: 1));
    }
}
