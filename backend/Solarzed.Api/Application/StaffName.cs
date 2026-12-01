using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Solarzed.Api.Infrastructure;

namespace Solarzed.Api.Application;

/// <summary>The name to show for a staff member: their display name when set, otherwise their username.</summary>
public static class StaffName
{
    public static async Task<string> Of(AppDbContext db, ClaimsPrincipal? user, CancellationToken ct = default)
    {
        var username = AuditLog.Actor(user);
        var display = await db.AdminUsers.AsNoTracking().Where(u => u.Username == username)
            .Select(u => u.DisplayName).FirstOrDefaultAsync(ct);
        var name = string.IsNullOrWhiteSpace(display) ? username : display.Trim();
        return name.Length > 100 ? name[..100] : name;
    }
}
