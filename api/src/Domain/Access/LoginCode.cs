using System.Globalization;
using System.Security.Cryptography;

namespace StoneLasley.Domain.Access;

/// <summary>
/// The code a Client chooses for their login. Unlike an <see cref="AccessCode"/> a person picked it, so it's guessable:
/// it's stored as salted PBKDF2, and only ever checked against the login its email names.
/// </summary>
public static class LoginCode
{
    public const int MinLength = 8;

    /// <summary>Stone's login reads every Private Post and manages access, so its code is longer.</summary>
    public const int OwnerMinLength = 12;

    public const int MaxLength = 128;

    private const int Iterations = 600_000;
    private const int SaltBytes = 16;
    private const int KeyBytes = 32;

    // Checked when an email has no login, so that answer takes as long as a wrong code.
    private static readonly string Decoy = Hash("no login has this code");

    /// <summary><c>{iterations}.{salt}.{key}</c>, so the cost can rise without breaking stored codes.</summary>
    public static string Hash(string code)
    {
        var salt = RandomNumberGenerator.GetBytes(SaltBytes);
        return string.Join('.', Iterations.ToString(CultureInfo.InvariantCulture), Convert.ToBase64String(salt), Convert.ToBase64String(Derive(code, salt, Iterations)));
    }

    /// <summary>Whether the code matches. A null hash (no such login) takes the same time and is false.</summary>
    public static bool Verify(string code, string? hash)
    {
        var parts = (hash ?? Decoy).Split('.');
        var key = Derive(code, Convert.FromBase64String(parts[1]), int.Parse(parts[0], CultureInfo.InvariantCulture));
        return CryptographicOperations.FixedTimeEquals(key, Convert.FromBase64String(parts[2])) && hash is not null;
    }

    private static byte[] Derive(string code, byte[] salt, int iterations) =>
        Rfc2898DeriveBytes.Pbkdf2(code, salt, iterations, HashAlgorithmName.SHA256, KeyBytes);
}
