using Microsoft.Extensions.Options;
using StoneLasley.Application.Common.Interfaces;
using StoneLasley.Domain.Access;

namespace StoneLasley.Application.Access;

public sealed record IssuedCode(string ClientId, string Code, string Link);

public sealed record Exchanged(string Session, string ClientName);

/// <summary>A Client unlocked by a live grant or login. Owner is Stone signed in through his login, never an Access Code.</summary>
public sealed record AccessSession(string ClientId, string ClientName, bool Owner = false);

/// <summary>
/// Issues, revokes and exchanges Access Codes. An exchange returns a signed session value naming the grant; every
/// protected read resolves it against the grant row again, so revocation takes effect on the next request.
/// </summary>
public sealed class AccessService(
    ID1Database database, IEmailSender email, LoginService logins, SessionSigner signer, IOptions<AccessOptions> options)
{
    private const string Now = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

    /// <summary>
    /// A new code for the Client, emailed to them as a one-click link; null if there's no such Client. The email goes
    /// first: only once the provider accepts it is the code stored and any earlier one revoked, so when sending fails
    /// (<see cref="EmailNotSentException"/>) nothing changes. The address is used for this send and kept nowhere.
    /// </summary>
    public async Task<IssuedCode?> IssueAsync(string clientId, string address, CancellationToken cancellationToken)
    {
        if ((await database.QueryAsync("SELECT id FROM clients WHERE id = ?", [clientId], cancellationToken)).Count == 0)
        {
            return null;
        }
        if (options.Value.SiteUrl is not { IsAbsoluteUri: true } site)
        {
            throw new EmailNotSentException("Access__SiteUrl isn't set, so there's no site to link to.");
        }
        var code = AccessCode.New();
        await email.SendAsync(AccessEmail.For(address, site, code), cancellationToken);
        await database.BatchAsync(
        [
            new D1Statement($"UPDATE access_grants SET revoked_at = {Now} WHERE client_id = ? AND revoked_at IS NULL", [clientId]),
            new D1Statement(
                "INSERT INTO access_grants (id, client_id, code_hash) VALUES (?, ?, ?)",
                [Guid.CreateVersion7().ToString("N"), clientId, AccessCode.Hash(code)]),
        ], cancellationToken);
        return new IssuedCode(clientId, code, AccessEmail.Link(site, code));
    }

    /// <summary>Ends all of the Client's access: their login, any Access Code and any open invite.</summary>
    public Task RevokeAsync(string clientId, CancellationToken cancellationToken) =>
        database.BatchAsync(
        [
            new D1Statement($"UPDATE access_grants SET revoked_at = {Now} WHERE client_id = ? AND revoked_at IS NULL", [clientId]),
            new D1Statement("DELETE FROM client_logins WHERE client_id = ?", [clientId]),
            new D1Statement("DELETE FROM client_invites WHERE client_id = ?", [clientId]),
        ], cancellationToken);

    /// <summary>A session for a live code, or null for anything else (unknown, revoked, or a removed Client).</summary>
    public async Task<Exchanged?> ExchangeAsync(string code, CancellationToken cancellationToken)
    {
        var rows = await database.QueryAsync(
            """
            SELECT g.id, c.name FROM access_grants g JOIN clients c ON c.id = g.client_id
            WHERE g.code_hash = ? AND g.revoked_at IS NULL
            """,
            [AccessCode.Hash(code)],
            cancellationToken);
        return rows.Count == 0
            ? null
            : new Exchanged(signer.Sign(rows[0].GetProperty("id").GetString()!), rows[0].GetProperty("name").GetString()!);
    }

    /// <summary>The Client a session value unlocks, checked against its grant or login now; null if forged or revoked.</summary>
    public async Task<AccessSession?> ResolveAsync(string? session, CancellationToken cancellationToken)
    {
        if (signer.Verify(session) is not { } grantId)
        {
            return null;
        }
        // A grant's id has no dots; a login's payload does.
        if (grantId.Contains('.', StringComparison.Ordinal))
        {
            return await logins.ResolveAsync(grantId, cancellationToken);
        }
        var rows = await database.QueryAsync(
            """
            SELECT c.id, c.name FROM access_grants g JOIN clients c ON c.id = g.client_id
            WHERE g.id = ? AND g.revoked_at IS NULL
            """,
            [grantId],
            cancellationToken);
        return rows.Count == 0 ? null : new AccessSession(rows[0].GetProperty("id").GetString()!, rows[0].GetProperty("name").GetString()!);
    }
}
