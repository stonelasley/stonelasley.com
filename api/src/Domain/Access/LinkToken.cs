using System.Security.Cryptography;
using System.Text;

namespace StoneLasley.Domain.Access;

/// <summary>The secret in an invite or reset link: 128 random bits. Only its hash is stored, and with that much entropy a plain SHA-256 is enough.</summary>
public static class LinkToken
{
    public static string New() => RandomNumberGenerator.GetHexString(32, lowercase: true);

    public static string Hash(string token) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}
