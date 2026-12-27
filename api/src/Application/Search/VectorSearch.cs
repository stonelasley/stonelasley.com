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
            SELECT p.id, p.title, p.slug, p.area, p.date, p.hero, p.watch, p.excerpt, c.text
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
                        match.PostId, Text(row, "title"), Text(row, "slug"), Text(row, "area"), Text(row, "date"), match.Score, Opening(Text(row, "text"), Text(row, "excerpt")),
                        PostColumns.HeroFromRow(row), SearchWatch.Of(PostColumns.WatchFromRow(row)));
                }),
        ];
    }

    /// <summary>
    /// The chunks at or above the cosine floor, best first, with their text: the passages an answer is written
    /// from. Only public, published Posts, like every search.
    /// </summary>
    public async Task<IReadOnlyList<Passage>> PassagesAsync(float[] vector, string? area, int limit, CancellationToken cancellationToken)
    {
        var settings = options.Value.Vector;
        var matches = (await index.QueryAsync(settings.IndexVersion, vector, settings.TopK, area, cancellationToken))
            .Where(match => match.Score >= settings.CosineFloor)
            .OrderByDescending(match => match.Score)
            .ToList();
        if (matches.Count == 0)
        {
            return [];
        }

        var rows = await database.QueryAsync(
            $"""
            SELECT p.id, p.title, p.slug, p.area, p.watch, c.idx, c.text
            FROM posts p JOIN post_chunks c ON c.post_id = p.id
            WHERE p.audience = '{PostColumns.PublicAudience}' AND p.status = '{PostColumns.PublishedStatus}'
              AND (p.id || ':' || c.idx) IN (SELECT value FROM json_each(?))
            """,
            [JsonSerializer.Serialize(matches.Select(match => match.Id))],
            cancellationToken);
        var chunks = rows.ToDictionary(row => VectorIndexer.VectorId(Text(row, "id"), row.GetProperty("idx").GetInt32()));

        return
        [
            .. matches
                .Where(match => chunks.ContainsKey(match.Id))
                .Take(limit)
                .Select(match =>
                {
                    var row = chunks[match.Id];
                    return new Passage(Text(row, "id"), Text(row, "title"), Text(row, "slug"), Text(row, "area"), Text(row, "text"), match.Score, PostColumns.WatchFromRow(row)?.Concept ?? false);
                }),
        ];
    }

    // A chunk starts with its "Title — Heading" line; the excerpt is the prose after it. A chunk with no prose, such
    // as a Sources list, falls back to the Post's stored excerpt (#135).
    private static string Opening(string chunk, string postExcerpt)
    {
        var start = chunk.IndexOf("\n\n", StringComparison.Ordinal);
        var opening = Excerpt.From(start < 0 ? chunk : chunk[(start + 2)..]);
        return opening.Length > 0 ? opening : postExcerpt;
    }

    private static string Text(JsonElement row, string column) => row.GetProperty(column).GetString()!;
}

/// <summary>One chunk of a Post, as the vector leg found it. <paramref name="Concept"/> marks a watch that was never made.</summary>
public sealed record Passage(string PostId, string Title, string Slug, string Area, string Text, double Score, bool Concept);

public sealed record RankedPost(
    string Id, string Title, string Slug, string Area, string Date, double Score, string Excerpt, string? Hero, SearchWatch? Watch)
{
    public SearchHit ToHit() => new(Id, Title, Slug, Area, Date, [new HighlightPart(Excerpt, false)], Hero, Watch);
}
