namespace StoneLasley.Api.FunctionalTests.SearchEval;

public class AnswerMetricsTests
{
    private static readonly Dictionary<string, int> Judged = new() { ["a"] = 2, ["b"] = 1 };

    private static AnswerOutcome Answered(params string[] cited) => new(new EvalQuery("exact", "q", Judged), cited);

    private static AnswerOutcome Refused() => new(new EvalQuery("exact", "q", Judged), null);

    [Test]
    public void Grounded_counts_answers_citing_a_judged_post_and_a_refusal_counts_against_it()
    {
        var scores = AnswerMetrics.Score([Answered("a"), Answered("x", "b"), Answered("x"), Refused()]);

        scores.Overall.Grounded.ShouldBe(0.5);
    }

    [Test]
    public void Answered_is_the_share_of_graded_queries_that_were_not_refused()
    {
        var scores = AnswerMetrics.Score([Answered("x"), Refused(), Refused(), Refused()]);

        scores.Overall.Answered.ShouldBe(0.25);
    }

    [Test]
    public void Precision_averages_each_answers_share_of_judged_citations_and_skips_refusals()
    {
        var scores = AnswerMetrics.Score([Answered("a", "x"), Answered("b"), Refused()]);

        scores.Overall.Precision.ShouldBe(0.75);
    }

    [Test]
    public void Precision_is_zero_when_nothing_was_answered()
    {
        AnswerMetrics.Score([Refused()]).Overall.Precision.ShouldBe(0);
    }

    [Test]
    public void No_answer_queries_score_only_as_refusals()
    {
        var none = new EvalQuery("none", "q", null);

        var scores = AnswerMetrics.Score([Answered("a"), new(none, null), new(none, ["x"]), new(none, null)]);

        scores.Refused.ShouldBe(2.0 / 3, tolerance: 0.00001);
        scores.Overall.ShouldBe(new AnswerTypeScores(1, 1, 1));
    }

    [Test]
    public void Graded_queries_are_also_scored_per_query_type()
    {
        var conceptual = new EvalQuery("conceptual", "q", Judged);

        var scores = AnswerMetrics.Score([Answered("a"), Refused(), new(conceptual, ["x"]), new(conceptual, null)]);

        scores.ByType.Keys.ShouldBe(["exact", "conceptual"], ignoreOrder: true);
        scores.ByType["exact"].ShouldBe(new AnswerTypeScores(0.5, 0.5, 1));
        scores.ByType["conceptual"].ShouldBe(new AnswerTypeScores(0.5, 0, 0));
    }
}
