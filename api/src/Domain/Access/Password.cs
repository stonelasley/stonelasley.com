using System.Globalization;
using System.Security.Cryptography;

namespace StoneLasley.Domain.Access;

/// <summary>
/// The password a Client chooses for their login. A person picked it, so it's guessable:
/// it's stored as salted PBKDF2, and only ever checked against the login its email names.
/// </summary>
public static class Password
{
    public const int MinLength = 8;

    /// <summary>Stone's login reads every Private Post and manages access, so its password is longer.</summary>
    public const int OwnerMinLength = 12;

    public const int MaxLength = 128;

    private const int Iterations = 600_000;
    private const int SaltBytes = 16;
    private const int KeyBytes = 32;

    // Checked when an email has no login, so that answer takes as long as a wrong password.
    private static readonly string Decoy = Hash("no login has this password");

    /// <summary><c>{iterations}.{salt}.{key}</c>, so the cost can rise without breaking stored passwords.</summary>
    public static string Hash(string password)
    {
        var salt = RandomNumberGenerator.GetBytes(SaltBytes);
        return string.Join('.', Iterations.ToString(CultureInfo.InvariantCulture), Convert.ToBase64String(salt), Convert.ToBase64String(Derive(password, salt, Iterations)));
    }

    /// <summary>Whether the password matches. A null hash (no such login) takes the same time and is false.</summary>
    public static bool Verify(string password, string? hash)
    {
        var parts = (hash ?? Decoy).Split('.');
        var key = Derive(password, Convert.FromBase64String(parts[1]), int.Parse(parts[0], CultureInfo.InvariantCulture));
        return CryptographicOperations.FixedTimeEquals(key, Convert.FromBase64String(parts[2])) && hash is not null;
    }

    private static byte[] Derive(string password, byte[] salt, int iterations) =>
        Rfc2898DeriveBytes.Pbkdf2(password, salt, iterations, HashAlgorithmName.SHA256, KeyBytes);
}
