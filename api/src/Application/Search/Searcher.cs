using Microsoft.Extensions.Options;
using StoneLasley.Domain.Ask;
using StoneLasley.Domain.Posts;
using StoneLasley.Domain.Search;

namespace StoneLasley.Application.Search;

/// <summary>One chunk of a public Post, as an answer is grounded in it.</summary>
public sealed record Passage(string PostId, string Title, string Slug, string Area, string Text);

/// <summary>
/// Answers a search with the configured leg, or with both fused by Reciprocal Rank Fusion.
/// </summary>
public sealed class Searcher(KeywordSearch keyword, VectorSearch vector, IOptions<SearchOptions> options)
{
    public Task<SearchResult> SearchAsync(string query, ContentArea? area, SearchMode? mode, CancellationToken cancellationToken) =>
        (mode ?? options.Value.Mode) switch
        {
            SearchMode.Keyword => keyword.SearchAsync(query, area, cancellationToken),
            SearchMode.Vector => vector.SearchAsync(query, area, cancellationToken),
            _ => HybridAsync(query, area, cancellationToken),
        };

    /// <summary>
    /// What an answer draws on: one chunk from each of the top <paramref name="limit"/> Posts in the hybrid ranking,
    /// across every Content Area. That's the vector leg's best chunk where it found the Post, otherwise the chunk with
    /// the most of the query's words. Empty when neither leg finds anything, so off-topic questions never reach the
    /// model: the vector leg already drops chunks under the cosine floor (ADR 0004).
    /// </summary>
    public async Task<IReadOnlyList<Passage>> PassagesAsync(string query, int limit, CancellationToken cancellationToken)
    {
        if (SearchText.MatchExpression(query) is not { } match || SearchText.AllTermsExpression(query) is not { } allTerms)
        {
            return [];
        }
        var fused = await FuseAsync(match, allTerms, null, vector.EmbedQueryAsync(query, cancellationToken), cancellationToken);
        var top = fused.Ranking.Take(limit).Select(result => result.Id).ToList();
        var keywordOnly = top.Where(id => !fused.Vector.ContainsKey(id)).ToList();
        var chunks = keywordOnly.Count == 0 ? new Dictionary<string, IReadOnlyList<string>>() : await vector.ChunksAsync(keywordOnly, cancellationToken);

        var passages = new List<Passage>();
        foreach (var id in top)
        {
            if (fused.Vector.TryGetValue(id, out var post))
            {
                passages.Add(new Passage(id, post.Title, post.Slug, post.Area, post.Chunk));
            }
            else if (Passages.BestChunk(chunks.GetValueOrDefault(id) ?? [], query) is { } text)
            {
                var hit = fused.Keyword[id];
                passages.Add(new Passage(id, hit.Title, hit.Slug, hit.Area, text));
            }
        }
        return passages;
    }

    private async Task<SearchResult> HybridAsync(string query, ContentArea? area, CancellationToken cancellationToken)
    {
        var areaSlug = area?.Slug();
        if (SearchText.MatchExpression(query) is not { } match || SearchText.AllTermsExpression(query) is not { } allTerms)
        {
            return new SearchResult(query, areaSlug, [], new Dictionary<string, int>());
        }

        // Every step is a Worker round trip, so the keyword queries run while the query is embedded, and both vector
        // ranks start as soon as it is.
        var embedding = vector.EmbedQueryAsync(query, cancellationToken);
        var fusing = FuseAsync(match, allTerms, areaSlug, embedding, cancellationToken);
        var keywordAreas = keyword.MatchedAreasAsync(match, cancellationToken);
        // Counts cover every area, whatever the filter: any Post either leg matched.
        var everywhereRanking = areaSlug is null ? null : VectorRankAsync(embedding, null, cancellationToken);
        await Task.WhenAll(fusing, keywordAreas, everywhereRanking ?? Task.CompletedTask);

        // The excerpt is the FTS5 snippet when the keyword leg matched, otherwise the opening of the best chunk.
        var fused = await fusing;
        var results = fused.Ranking
            .Take(options.Value.Limit)
            .Select(result => fused.Keyword.TryGetValue(result.Id, out var hit)
                ? hit
                : fused.Vector[result.Id].ToHit())
            .ToList();

        var matched = new Dictionary<string, string>(await keywordAreas);
        foreach (var hit in everywhereRanking is null ? fused.Vector.Values : await everywhereRanking)
        {
            matched.TryAdd(hit.Id, hit.Area);
        }
        var counts = matched.Values.GroupBy(a => a).OrderBy(group => group.Key, StringComparer.Ordinal).ToDictionary(group => group.Key, group => group.Count());

        return new SearchResult(query, areaSlug, results, counts);
    }

    /// <summary>Both legs' hits by Post id, and their fusion, best first.</summary>
    private sealed record Fused(IReadOnlyList<FusedResult> Ranking, IReadOnlyDictionary<string, SearchHit> Keyword, IReadOnlyDictionary<string, RankedPost> Vector);

    private async Task<Fused> FuseAsync(string match, string allTerms, string? areaSlug, Task<float[]> embedding, CancellationToken cancellationToken)
    {
        var keywordRanking = keyword.RankAsync(match, allTerms, areaSlug, cancellationToken);
        var vectorRanking = VectorRankAsync(embedding, areaSlug, cancellationToken);
        await Task.WhenAll(keywordRanking, vectorRanking);

        var (keywordHits, allTermsIds) = await keywordRanking;
        var vectorHits = await vectorRanking;
        var rrf = options.Value.Rrf;
        var ranking = Fusion.Promote(
            Fusion.ReciprocalRank(
                [
                    new RankedList([.. keywordHits.Select(hit => hit.Id)], rrf.KeywordWeight),
                    new RankedList([.. vectorHits.Select(hit => hit.Id)], rrf.VectorWeight),
                ],
                rrf.K),
            allTermsIds);
        return new Fused(ranking, keywordHits.ToDictionary(hit => hit.Id), vectorHits.ToDictionary(hit => hit.Id));
    }

    private async Task<IReadOnlyList<RankedPost>> VectorRankAsync(Task<float[]> embedding, string? area, CancellationToken cancellationToken) =>
        await vector.RankAsync(await embedding, area, cancellationToken);
}
