namespace StoneLasley.Domain.Posts;

/// <summary>
/// Who may read a Post: Public (anyone), Clients (every Client), or named Clients by ULID. Anything but Public
/// is a Private Post.
/// </summary>
public sealed record Audience
{
    private const string ClientPrefix = "client:";

    private Audience(string stored) => Stored = stored;

    public static Audience Public { get; } = new("public");

    public static Audience Clients { get; } = new("clients");

    public static Audience ForClient(string clientId) => ForClients(clientId);

    /// <summary>The named Clients, whatever order or how often each is given.</summary>
    public static Audience ForClients(params IEnumerable<string> clientIds)
    {
        var ids = clientIds.Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToList();
        return ids.Count == 0
            ? throw new ArgumentException("An Audience of named Clients needs at least one.", nameof(clientIds))
            : new Audience(ClientPrefix + string.Join(',', ids));
    }

    /// <summary>
    /// How the Audience is written to D1: <c>public</c>, <c>clients</c> or <c>client:{ULID}</c>, with a comma between
    /// ULIDs when it names several. ULIDs have a fixed length, so a query may match one with <c>instr</c>.
    /// </summary>
    public string Stored { get; }

    public bool IsPublic => this == Public;

    /// <summary>The Clients this Post is for by name; empty for Public and Clients.</summary>
    public IReadOnlyList<string> ClientIds =>
        Stored.StartsWith(ClientPrefix, StringComparison.Ordinal) ? Stored[ClientPrefix.Length..].Split(',') : [];

    /// <summary>Whether the Client with this ULID may read the Post.</summary>
    public bool Admits(string clientId) => this == Clients || ClientIds.Contains(clientId);

    public static Audience FromStored(string stored) => stored switch
    {
        "public" => Public,
        "clients" => Clients,
        _ when stored.StartsWith(ClientPrefix, StringComparison.Ordinal) => new Audience(stored),
        _ => throw new ArgumentOutOfRangeException(nameof(stored), stored, "Not a stored Audience."),
    };

    public override string ToString() => Stored;
}
