using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace Solarzed.Api.Domain;

/// <summary>
/// Tracked: the roll passes from buyer to buyer by transfer, and only the installer holding it registers the warranty.
/// Serial: no transfer needed; the last buyer enters the Serial Number and the warranty is activated.
/// </summary>
public enum WarrantyMode { Tracked, Serial }

public class Product
{
    [Key, MaxLength(24)] public string Code { get; set; } = "";
    [MaxLength(120)] public string Name { get; set; } = "";
    public WarrantyType Type { get; set; }
    // The product group («گروه محصول») the model is filed under; null for models defined before groups existed.
    public int? GroupId { get; set; }
    [MaxLength(80)] public string Series { get; set; } = "";
    [MaxLength(2000)] public string Description { get; set; } = "";
    public bool Archived { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    // Technical specifications from datasheet
    [Column(TypeName = "decimal(5,2)")] public decimal? ThicknessMil { get; set; }
    public int? Vlt { get; set; }         // Visible Light Transmission %
    public int? Irr { get; set; }         // IR Rejection at 950nm %
    public int? Uv { get; set; }          // UV Rejection %
    public int? Tser { get; set; }        // Total Solar Energy Rejection %
    public int? WarrantyMonths { get; set; }
    public WarrantyMode WarrantyMode { get; set; } = WarrantyMode.Tracked;
}
