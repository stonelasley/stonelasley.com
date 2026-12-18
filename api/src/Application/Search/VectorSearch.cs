using System.Globalization;
using System.Text.Json;
using Microsoft.Extensions.Options;
using StoneLasley.Application.Common.Interfaces;
using StoneLasley.Application.Ingest;
using StoneLasley.Application.Posts;
using StoneLasley.Domain.Posts;
using StoneLasley.Domain.Search;

namespace StoneLasley.Application.Search;

/// <summary>
/// The vector leg: embed the query, fetch the nearest chunks, drop those under the cosine floor, and score each
/// Post by its best chunk. The excerpt is the opening of that chunk.
/// </summary>
public sealed class VectorSearch(ID1Database database, IEmbedder embedder, IVectorIndex index, IOptions<SearchOptions> options)
{
    public async Task<SearchResult> SearchAsync(string query, ContentArea? area, CancellationToken cancellationToken)
    {
        var areaSlug = area?.Slug();
        if (SearchText.MatchExpression(query) is null)
        {
            return new SearchResult(query, areaSlug, [], new Dictionary<string, int>());
        }

        var vector = await EmbedQueryAsync(query, cancellationToken);
        var ranked = await RankAsync(vector, areaSlug, cancellationToken);
        var everywhere = area is null ? ranked : await RankAsync(vector, null, cancellationToken);

        var counts = everywhere.GroupBy(post => post.Area).OrderBy(group => group.Key, StringComparer.Ordinal).ToDictionary(group => group.Key, group => group.Count());
        return new SearchResult(
            query,
            areaSlug,
            [.. ranked.Select(post => post.ToHit())],
            counts);
    }

    public async Task<float[]> EmbedQueryAsync(string query, CancellationToken cancellationToken) =>
        (await embedder.EmbedAsync([query], cancellationToken))[0];

    /// <summary>Posts ranked by their best chunk's similarity, for fusion as well as the vector-only mode.</summary>
    public async Task<IReadOnlyList<RankedPost>> RankAsync(float[] vector, string? area, CancellationToken cancellationToken)
    {
        var settings = options.Value.Vector;
        var matches = await index.QueryAsync(settings.IndexVersion, vector, settings.TopK, area, cancellationToken);
        var best = ChunkRollup.BestPerPost(
            matches.Select(match => new ChunkScore(match.PostId, int.Parse(match.Id[(match.Id.LastIndexOf(':') + 1)..], CultureInfo.InvariantCulture), match.Score)),
            settings.CosineFloor);
        if (best.Count == 0)
        {
            return [];
        }

        var rows = await database.QueryAsync(
            $"""
            SELECT p.id, p.title, p.slug, p.area, p.date, p.hero, p.watch, c.text
            FROM posts p JOIN post_chunks c ON c.post_id = p.id
            WHERE p.audience = '{PostColumns.PublicAudience}' AND p.status = '{PostColumns.PublishedStatus}'
              AND (p.id || ':' || c.idx) IN (SELECT value FROM json_each(?))
            """,
            [JsonSerializer.Serialize(best.Select(chunk => VectorIndexer.VectorId(chunk.PostId, chunk.Chunk)))],
            cancellationToken);
        var posts = rows.ToDictionary(row => Text(row, "id"));

        return
        [
            .. best
                .Where(match => posts.ContainsKey(match.PostId))
                .OrderByDescending(match => match.Score)
                .Select(match =>
                {
                    var row = posts[match.PostId];
                    return new RankedPost(
                        match.PostId, Text(row, "title"), Text(row, "slug"), Text(row, "area"), Text(row, "date"), match.Score, Opening(Text(row, "text")),
                        PostColumns.HeroFromRow(row), SearchWatch.Of(PostColumns.WatchFromRow(row)), Text(row, "text"));
                }),
        ];
    }

    /// <summary>Every chunk of each public, published Post in <paramref name="postIds"/>, in order, by Post id.</summary>
    public async Task<IReadOnlyDictionary<string, IReadOnlyList<string>>> ChunksAsync(IReadOnlyList<string> postIds, CancellationToken cancellationToken)
    {
        var rows = await database.QueryAsync(
            $"""
            SELECT c.post_id, c.text
            FROM post_chunks c JOIN posts p ON p.id = c.post_id
            WHERE p.audience = '{PostColumns.PublicAudience}' AND p.status = '{PostColumns.PublishedStatus}'
              AND c.post_id IN (SELECT value FROM json_each(?))
            ORDER BY c.post_id, c.idx
            """,
            [JsonSerializer.Serialize(postIds)],
            cancellationToken);
        return rows
            .GroupBy(row => Text(row, "post_id"))
            .ToDictionary(group => group.Key, group => (IReadOnlyList<string>)[.. group.Select(row => Text(row, "text"))]);
    }

    // A chunk starts with its "Title — Heading" line; the excerpt is the prose after it.
    private static string Opening(string chunk)
    {
        var start = chunk.IndexOf("\n\n", StringComparison.Ordinal);
        return Excerpt.From(start < 0 ? chunk : chunk[(start + 2)..]);
    }

    private static string Text(JsonElement row, string column) => row.GetProperty(column).GetString()!;
}

/// <summary>A Post the vector leg found. <paramref name="Chunk"/> is its best chunk in full, which Ask answers from.</summary>
public sealed record RankedPost(
    string Id, string Title, string Slug, string Area, string Date, double Score, string Excerpt, string? Hero, SearchWatch? Watch, string Chunk)
{
    public SearchHit ToHit() => new(Id, Title, Slug, Area, Date, [new HighlightPart(Excerpt, false)], Hero, Watch);
}
