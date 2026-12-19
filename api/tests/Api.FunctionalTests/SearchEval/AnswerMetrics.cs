namespace StoneLasley.Api.FunctionalTests.SearchEval;

/// <summary>What /ask did with one eval query: the slugs of the Posts its answer cites, or null when it refused.</summary>
public sealed record AnswerOutcome(EvalQuery Query, IReadOnlyList<string>? Cited);

/// <summary>
/// <paramref name="Answered"/>: share not refused. <paramref name="Grounded"/>: share whose answer cites a judged Post
/// (a refusal isn't). <paramref name="Precision"/>: each answer's share of judged citations, averaged over answers.
/// </summary>
public sealed record AnswerTypeScores(double Answered, double Grounded, double Precision);

/// <summary>Scores over the graded queries, overall and per type, and the share of 'none' queries refused.</summary>
public sealed record AnswerScores(AnswerTypeScores Overall, IReadOnlyDictionary<string, AnswerTypeScores> ByType, double Refused);

/// <summary>How "Ask" answers score against the graded queries (#30). Judged slugs are the Posts a good answer cites.</summary>
public static class AnswerMetrics
{
    public static AnswerScores Score(IReadOnlyList<AnswerOutcome> outcomes)
    {
        var graded = outcomes.Where(o => o.Query.Type != "none").ToList();
        var none = outcomes.Where(o => o.Query.Type == "none").ToList();
        return new(
            Aggregate(graded),
            graded.GroupBy(o => o.Query.Type).ToDictionary(g => g.Key, g => Aggregate([.. g])),
            none.Count == 0 ? 0 : none.Average(o => o.Cited is null ? 1.0 : 0));
    }

    private static AnswerTypeScores Aggregate(IReadOnlyList<AnswerOutcome> outcomes)
    {
        var answers = outcomes.Where(o => o.Cited is { Count: > 0 }).ToList();
        return new(
            outcomes.Average(o => o.Cited is null ? 0.0 : 1),
            outcomes.Average(o => o.Cited?.Any(o.Query.Judged!.ContainsKey) == true ? 1.0 : 0),
            answers.Count == 0 ? 0 : answers.Average(o => (double)o.Cited!.Count(o.Query.Judged!.ContainsKey) / o.Cited!.Count));
    }
}
