namespace StoneLasley.Api.FunctionalTests.SearchEval;

/// <summary>What one mode returned for a query, best first. A 'none' query has nothing to score against.</summary>
public sealed record ModeResult(IReadOnlyList<string> Ranked, double? Ndcg5);

/// <summary>One query's results in every mode.</summary>
public sealed record QueryResult(string Q, string Type, IReadOnlyDictionary<string, ModeResult> Modes);

/// <summary>The rows behind the averages, so a bad run can be explained afterwards.</summary>
public static class QueryResults
{
    public static IReadOnlyList<QueryResult> From(
        IReadOnlyList<EvalQuery> queries, IReadOnlyDictionary<string, Dictionary<EvalQuery, IReadOnlyList<string>>> results) =>
        [.. queries.Select(query => new QueryResult(query.Q, query.Type, results.ToDictionary(
            mode => mode.Key,
            mode => new ModeResult(
                mode.Value[query],
                query.Judged is { } judged ? EvalMetrics.Round(EvalMetrics.NdcgAt(5, mode.Value[query], judged)) : null))))];
}
