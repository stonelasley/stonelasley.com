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
    /// The site invite and reset links point at. Logins are per environment, so each links to its own site. Optional so an
    /// environment without it still starts; creating a link there fails instead.
    /// </summary>
    public Uri? SiteUrl { get; set; }
}
