using Microsoft.Extensions.Options;
using StoneLasley.Domain.Posts;
using StoneLasley.Domain.Search;

namespace StoneLasley.Application.Search;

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
        var keywordRanking = keyword.RankAsync(match, allTerms, areaSlug, cancellationToken);
        var keywordAreas = keyword.MatchedAreasAsync(match, cancellationToken);
        var vectorRanking = VectorRankAsync(areaSlug);
        // Counts cover every area, whatever the filter: any Post either leg matched.
        var everywhereRanking = areaSlug is null ? vectorRanking : VectorRankAsync(null);
        await Task.WhenAll(keywordRanking, keywordAreas, vectorRanking, everywhereRanking);

        var (keywordHits, allTermsIds) = await keywordRanking;
        var vectorHits = await vectorRanking;
        var rrf = options.Value.Rrf;
        var fused = Fusion.Promote(
            Fusion.ReciprocalRank(
                [
                    new RankedList([.. keywordHits.Select(hit => hit.Id)], rrf.KeywordWeight),
                    new RankedList([.. vectorHits.Select(hit => hit.Id)], rrf.VectorWeight),
                ],
                rrf.K),
            allTermsIds);

        // The excerpt is the FTS5 snippet when the keyword leg matched, otherwise the opening of the best chunk.
        var byKeyword = keywordHits.ToDictionary(hit => hit.Id);
        var byVector = vectorHits.ToDictionary(hit => hit.Id);
        var results = fused
            .Take(options.Value.Limit)
            .Select(result => byKeyword.TryGetValue(result.Id, out var hit)
                ? hit
                : byVector[result.Id].ToHit())
            .ToList();

        var matched = new Dictionary<string, string>(await keywordAreas);
        foreach (var hit in await everywhereRanking)
        {
            matched.TryAdd(hit.Id, hit.Area);
        }
        var counts = matched.Values.GroupBy(a => a).OrderBy(group => group.Key, StringComparer.Ordinal).ToDictionary(group => group.Key, group => group.Count());

        return new SearchResult(query, areaSlug, results, counts);

        async Task<IReadOnlyList<RankedPost>> VectorRankAsync(string? rankArea) =>
            await vector.RankAsync(await embedding, rankArea, cancellationToken);
    }
}
