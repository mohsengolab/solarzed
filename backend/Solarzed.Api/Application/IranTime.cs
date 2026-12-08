namespace Solarzed.Api.Application;

/// <summary>The business runs on Iran time (UTC+03:30, no daylight saving since 2022). Timestamps are stored in UTC.</summary>
public static class IranTime
{
    static readonly TimeSpan Offset = new(3, 30, 0);

    public static DateTime Now => DateTime.UtcNow + Offset;
    public static DateOnly Today => DateOnly.FromDateTime(Now);
    public static DateTime FromUtc(DateTime utc) => utc + Offset;

    /// <summary>The UTC moment a calendar day starts in Iran.</summary>
    public static DateTime StartUtc(DateOnly day) => DateTime.SpecifyKind(day.ToDateTime(TimeOnly.MinValue) - Offset, DateTimeKind.Utc);
}
