using StoneLasley.Application.Common.Interfaces;

namespace StoneLasley.Application.Common;

/// <summary>Key/value settings and caches the API owns, in D1's meta table.</summary>
public sealed class MetaStore(ID1Database database)
{
    public async Task<string?> GetAsync(string key, CancellationToken cancellationToken)
    {
        var rows = await database.QueryAsync("SELECT value FROM meta WHERE key = ?", [key], cancellationToken);
        return rows.Count == 0 ? null : rows[0].GetProperty("value").GetString();
    }

    public Task PutAsync(string key, string value, CancellationToken cancellationToken) =>
        database.QueryAsync(
            """
            INSERT INTO meta (key, value) VALUES (?, ?)
            ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
            """,
            [key, value],
            cancellationToken);
}
