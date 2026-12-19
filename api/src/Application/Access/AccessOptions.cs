using System.ComponentModel.DataAnnotations;

namespace StoneLasley.Application.Access;

public sealed class AccessOptions
{
    public const string SectionName = "Access";

    /// <summary>Signs session values handed to the site. Rotating it signs every Client out.</summary>
    [Required]
    [MinLength(32)]
    public string SessionKey { get; set; } = string.Empty;

    /// <summary>
    /// The site emailed links point at. Codes are per environment, so each links to its own site. Optional so an
    /// environment without email still starts; issuing a code there fails instead.
    /// </summary>
    public Uri? SiteUrl { get; set; }
}
