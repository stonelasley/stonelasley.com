using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;

namespace StoneLasley.Application.Access;

/// <summary>Signs what a session names, as <c>{payload}.{HMAC-SHA256(payload)}</c> with the MAC in base64url.</summary>
public sealed class SessionSigner(IOptions<AccessOptions> options)
{
    public string Sign(string payload) => $"{payload}.{Mac(payload)}";

    /// <summary>The payload of a session this API signed, or null.</summary>
    public string? Verify(string? session)
    {
        var dot = session?.LastIndexOf('.') ?? -1;
        if (session is null || dot <= 0)
        {
            return null;
        }
        var payload = session[..dot];
        var expected = Encoding.ASCII.GetBytes(Mac(payload));
        var presented = Encoding.ASCII.GetBytes(session[(dot + 1)..]);
        return CryptographicOperations.FixedTimeEquals(expected, presented) ? payload : null;
    }

    private string Mac(string payload) =>
        Convert.ToBase64String(HMACSHA256.HashData(Encoding.UTF8.GetBytes(options.Value.SessionKey), Encoding.UTF8.GetBytes(payload)))
            .TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
