using System.ComponentModel.DataAnnotations;

namespace Solarzed.Api.Domain;

/// <summary>
/// A product group defined in admin «گروه‌های محصول» (e.g. Window Film, PPF, Colour PPF). Each group belongs to a warranty
/// type, which sets how its film models are warranted; models (Products) are filed under a group and roll receipt
/// picks the group first, then the model.
/// </summary>
public class ProductGroup
{
    [Key] public int Id { get; set; }
    [MaxLength(100)] public string Name { get; set; } = "";
    public WarrantyType Type { get; set; }
    [MaxLength(500)] public string Description { get; set; } = "";
    public bool Archived { get; set; }
}
