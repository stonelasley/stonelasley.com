using System.Globalization;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using StoneLasley.Application.Common.Interfaces;
using StoneLasley.Domain.Access;

namespace StoneLasley.Application.Access;

/// <summary>A link that sets up one Client's login, shown once.</summary>
public sealed record Invite(string ClientId, string Link, string ExpiresAt);

/// <summary>A signed-in session, and how long it lasts.</summary>
public sealed record SignedIn(string Session, string ClientName, int MaxAgeSeconds);

public enum SetupError
{
    /// <summary>The link was used, replaced, or has expired.</summary>
    Link,
    Email,
    EmailTaken,
    CodeTooShort,
    CodeTooLong,
}

public sealed record SetupResult(SignedIn? SignedIn, SetupError? Error, int MinLength = LoginCode.MinLength);

/// <summary>Where a Client's access stands. An invite can be open while a login or an older Access Code still works.</summary>
public sealed record ClientAccess(string Id, string Name, bool Owner, bool HasLogin, bool HasAccessCode, string? InviteExpiresAt);

/// <summary>
/// The logins Clients set up for themselves (ADR 0010): Stone sends an invite link, and the Client chooses the code
/// they sign in with alongside their email.
/// </summary>
public sealed partial class LoginService(
    ID1Database database, IEmailSender email, SessionSigner signer, TimeProvider clock, IOptions<AccessOptions> options, ILogger<LoginService> logger)
{
    private const string InvitePurpose = "invite";
    private const string ResetPurpose = "reset";
    private const string SessionPrefix = "login";
    private const int MaxFailedAttempts = 5;

    private static readonly TimeSpan InviteLife = TimeSpan.FromDays(7);
    private static readonly TimeSpan ResetLife = TimeSpan.FromHours(1);
    private static readonly TimeSpan ResetInterval = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan LockLife = TimeSpan.FromMinutes(15);
    private static readonly TimeSpan ClientSessionLife = TimeSpan.FromDays(365);
    private static readonly TimeSpan OwnerSessionLife = TimeSpan.FromDays(30);

    /// <summary>
    /// A new invite link for the Client, replacing any open one; null if there's no such Client. Whatever they sign in
    /// with now keeps working until they finish setup.
    /// </summary>
    public async Task<Invite?> InviteAsync(string clientId, CancellationToken cancellationToken)
    {
        if ((await database.QueryAsync("SELECT id FROM clients WHERE id = ?", [clientId], cancellationToken)).Count == 0)
        {
            return null;
        }
        var (token, link) = NewLink();
        var expires = await StoreAsync(clientId, token, InvitePurpose, InviteLife, cancellationToken);
        return new Invite(clientId, link, expires);
    }

    /// <summary>
    /// Sets the Client's email and code from an invite or reset link, and signs them in. The link is spent, any older
    /// Access Code stops working, and other devices are signed out.
    /// </summary>
    public async Task<SetupResult> SetUpAsync(string token, string address, string code, CancellationToken cancellationToken)
    {
        var tokenHash = AccessCode.Hash(token);
        var invites = await database.QueryAsync(
            """
            SELECT c.id, c.name, c.owner FROM client_invites i JOIN clients c ON c.id = i.client_id
            WHERE i.token_hash = ? AND i.expires_at > ?
            """,
            [tokenHash, At()],
            cancellationToken);
        if (invites.Count == 0)
        {
            return new SetupResult(null, SetupError.Link);
        }
        var (clientId, name, owner) = (Text(invites[0], "id"), Text(invites[0], "name"), IsOwner(invites[0]));
        var minLength = owner ? LoginCode.OwnerMinLength : LoginCode.MinLength;
        address = Normalise(address);
        if (!EmailAddress.IsValid(address))
        {
            return new SetupResult(null, SetupError.Email, minLength);
        }
        if (code.Length < minLength || code.Length > LoginCode.MaxLength)
        {
            return new SetupResult(null, code.Length < minLength ? SetupError.CodeTooShort : SetupError.CodeTooLong, minLength);
        }
        if ((await database.QueryAsync("SELECT id FROM client_logins WHERE email = ? AND client_id <> ?", [address, clientId], cancellationToken)).Count > 0)
        {
            return new SetupResult(null, SetupError.EmailTaken, minLength);
        }

        // One transaction, and each statement depends on the link still being there, so two submissions can't both use it.
        var loginId = Guid.CreateVersion7().ToString("N");
        await database.BatchAsync(
        [
            new D1Statement(
                """
                INSERT INTO client_logins (client_id, id, email, code_hash, created_at)
                SELECT client_id, ?, ?, ?, ? FROM client_invites WHERE token_hash = ?
                ON CONFLICT (client_id) DO UPDATE SET
                  id = excluded.id, email = excluded.email, code_hash = excluded.code_hash, created_at = excluded.created_at,
                  failed_attempts = 0, locked_until = NULL
                """,
                [loginId, address, LoginCode.Hash(code), At(), tokenHash]),
            new D1Statement(
                "UPDATE access_grants SET revoked_at = ? WHERE revoked_at IS NULL AND client_id = (SELECT client_id FROM client_logins WHERE id = ?)",
                [At(), loginId]),
            new D1Statement("DELETE FROM client_invites WHERE client_id = (SELECT client_id FROM client_logins WHERE id = ?)", [loginId]),
        ], cancellationToken);
        return (await database.QueryAsync("SELECT id FROM client_logins WHERE id = ?", [loginId], cancellationToken)).Count == 0
            ? new SetupResult(null, SetupError.Link)
            : new SetupResult(SignIn(loginId, name, owner), null, minLength);
    }

    /// <summary>
    /// A session for the right email and code, or null for anything else. Five wrong codes in a row lock the login for
    /// 15 minutes; devices already signed in stay signed in.
    /// </summary>
    public async Task<SignedIn?> SignInAsync(string address, string code, CancellationToken cancellationToken)
    {
        // The attempt is counted before the code is checked, in one statement, so parallel guesses can't outrun the lock.
        var logins = code.Length > LoginCode.MaxLength ? [] : await database.QueryAsync(
            """
            UPDATE client_logins SET
              failed_attempts = CASE WHEN locked_until IS NULL THEN failed_attempts + 1 ELSE 1 END,
              locked_until = CASE WHEN locked_until IS NULL AND failed_attempts + 1 >= ? THEN ? END
            WHERE email = ? AND (locked_until IS NULL OR locked_until <= ?)
            RETURNING id, client_id, code_hash
            """,
            [MaxFailedAttempts, At(LockLife), Normalise(address), At()],
            cancellationToken);
        var hash = logins.Count == 0 ? null : Text(logins[0], "code_hash");
        if (code.Length > LoginCode.MaxLength || !LoginCode.Verify(code, hash))
        {
            return null;
        }
        var loginId = Text(logins[0], "id");
        await database.QueryAsync("UPDATE client_logins SET failed_attempts = 0, locked_until = NULL WHERE id = ?", [loginId], cancellationToken);
        var clients = await database.QueryAsync("SELECT name, owner FROM clients WHERE id = ?", [Text(logins[0], "client_id")], cancellationToken);
        return clients.Count == 0 ? null : SignIn(loginId, Text(clients[0], "name"), IsOwner(clients[0]));
    }

    /// <summary>
    /// Emails a link to choose a new code, if the address has a login. Says nothing either way, so nobody can use it to
    /// find out who has one. At most one email every five minutes per login.
    /// </summary>
    public async Task ResetAsync(string address, CancellationToken cancellationToken)
    {
        address = Normalise(address);
        var logins = await database.QueryAsync(
            """
            SELECT l.client_id FROM client_logins l JOIN clients c ON c.id = l.client_id
            WHERE l.email = ? AND NOT EXISTS (
              SELECT 1 FROM client_invites i WHERE i.client_id = l.client_id AND i.purpose = ? AND i.created_at > ?)
            """,
            [address, ResetPurpose, At(-ResetInterval)],
            cancellationToken);
        if (logins.Count == 0)
        {
            return;
        }
        try
        {
            var (token, link) = NewLink();
            await email.SendAsync(AccessEmail.ForReset(address, options.Value.SiteUrl!, link), cancellationToken);
            await StoreAsync(Text(logins[0], "client_id"), token, ResetPurpose, ResetLife, cancellationToken);
        }
        catch (EmailNotSentException exception)
        {
            ResetNotSent(logger, exception);
        }
    }

    /// <summary>The login a session payload names, if it's still current; null if it expired or was replaced or revoked.</summary>
    public async Task<AccessSession?> ResolveAsync(string payload, CancellationToken cancellationToken)
    {
        if (payload.Split('.') is not [SessionPrefix, var loginId, var expires]
            || !long.TryParse(expires, NumberStyles.None, CultureInfo.InvariantCulture, out var seconds)
            || clock.GetUtcNow().ToUnixTimeSeconds() >= seconds)
        {
            return null;
        }
        var rows = await database.QueryAsync(
            "SELECT c.id, c.name, c.owner FROM client_logins l JOIN clients c ON c.id = l.client_id WHERE l.id = ?",
            [loginId],
            cancellationToken);
        return rows.Count == 0 ? null : new AccessSession(Text(rows[0], "id"), Text(rows[0], "name"), IsOwner(rows[0]));
    }

    /// <summary>Every Client, by name, with where their access stands.</summary>
    public async Task<IReadOnlyList<ClientAccess>> ClientsAsync(CancellationToken cancellationToken)
    {
        var rows = await database.QueryAsync(
            """
            SELECT c.id, c.name, c.owner,
              EXISTS (SELECT 1 FROM client_logins l WHERE l.client_id = c.id) AS has_login,
              EXISTS (SELECT 1 FROM access_grants g WHERE g.client_id = c.id AND g.revoked_at IS NULL) AS has_code,
              (SELECT max(i.expires_at) FROM client_invites i WHERE i.client_id = c.id AND i.purpose = ? AND i.expires_at > ?) AS invite_expires_at
            FROM clients c ORDER BY c.name, c.id
            """,
            [InvitePurpose, At()],
            cancellationToken);
        return [.. rows.Select(row => new ClientAccess(
            Text(row, "id"), Text(row, "name"), IsOwner(row),
            row.GetProperty("has_login").GetInt32() == 1,
            row.GetProperty("has_code").GetInt32() == 1,
            row.GetProperty("invite_expires_at").GetString()))];
    }

    private SignedIn SignIn(string loginId, string name, bool owner)
    {
        var life = owner ? OwnerSessionLife : ClientSessionLife;
        var expires = (clock.GetUtcNow() + life).ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture);
        return new SignedIn(signer.Sign($"{SessionPrefix}.{loginId}.{expires}"), name, (int)life.TotalSeconds);
    }

    private (string Token, string Link) NewLink()
    {
        if (options.Value.SiteUrl is not { IsAbsoluteUri: true } site)
        {
            throw new EmailNotSentException("Access__SiteUrl isn't set, so there's no site to link to.");
        }
        var token = AccessCode.New();
        return (token, AccessEmail.SetupLink(site, token));
    }

    private async Task<string> StoreAsync(string clientId, string token, string purpose, TimeSpan life, CancellationToken cancellationToken)
    {
        var expires = At(life);
        await database.BatchAsync(
        [
            new D1Statement("DELETE FROM client_invites WHERE client_id = ? AND purpose = ?", [clientId, purpose]),
            new D1Statement(
                "INSERT INTO client_invites (token_hash, client_id, purpose, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
                [AccessCode.Hash(token), clientId, purpose, At(), expires]),
        ], cancellationToken);
        return expires;
    }

    // The format of D1's own timestamps, so they compare as text.
    private string At(TimeSpan offset = default) =>
        (clock.GetUtcNow() + offset).ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture);

    private static string Normalise(string address) => address.Trim().ToLowerInvariant();

    private static bool IsOwner(JsonElement row) => row.GetProperty("owner").GetInt32() == 1;

    private static string Text(JsonElement row, string column) => row.GetProperty(column).GetString()!;

    [LoggerMessage(LogLevel.Error, "A login reset email didn't send.")]
    private static partial void ResetNotSent(ILogger logger, Exception exception);
}
