using System.ComponentModel.DataAnnotations;

namespace Solarzed.Api.Domain;

/// <summary>
/// A picture on a site account's profile: one "avatar" (profile picture) and up to two "shop" photos of the
/// installer's shop or workshop. Admins see them in Partners.
/// </summary>
public class ProfilePhoto
{
    public const int MaxShopPhotos = 2;
    public static readonly string[] Kinds = ["avatar", "shop"];

    [Key] public long Id { get; set; }
    public int UserId { get; set; }
    [MaxLength(10)] public string Kind { get; set; } = default!;
    [MaxLength(40)] public string ContentType { get; set; } = default!;   // image/jpeg, image/png, image/webp
    public byte[] Data { get; set; } = default!;
    public int SizeBytes { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
