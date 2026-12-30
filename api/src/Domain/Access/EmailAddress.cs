using System.Net.Mail;

namespace StoneLasley.Domain.Access;

/// <summary>The address a Client signs in with. Only its shape is checked.</summary>
public static class EmailAddress
{
    /// <summary>A bare address (no display name or padding) with a dotted domain.</summary>
    public static bool IsValid(string? address) =>
        address is { Length: > 0 and <= 254 }
        && MailAddress.TryCreate(address, out var parsed)
        && parsed.Address == address
        && parsed.Host.Contains('.', StringComparison.Ordinal)
        && !parsed.Host.EndsWith('.');
}
