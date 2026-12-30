namespace StoneLasley.Api.FunctionalTests.SearchEval;

public class QueryResultsTests
{
    [Test]
    public void Each_query_lists_what_every_mode_ranked_and_scored()
    {
        var graded = new EvalQuery("paraphrase", "tomato sauce", new Dictionary<string, int> { ["keto-ketchup"] = 2 });
        var none = new EvalQuery("none", "tax return", null);
        var rows = QueryResults.From([graded, none], new Dictionary<string, Dictionary<EvalQuery, IReadOnlyList<string>>>
        {
            ["keyword"] = new() { [graded] = ["keto-ketchup"], [none] = [] },
            ["vector"] = new() { [graded] = ["hard-bbq-sauce", "keto-ketchup"], [none] = ["hard-bbq-sauce"] },
        });

        rows.Select(r => (r.Q, r.Type)).ShouldBe([("tomato sauce", "paraphrase"), ("tax return", "none")]);
        rows[0].Modes["keyword"].Ranked.ShouldBe(["keto-ketchup"]);
        rows[0].Modes["keyword"].Ndcg5.ShouldBe(1);
        // The only relevant Post at rank 2: 1 / log2(3).
        rows[0].Modes["vector"].Ranked.ShouldBe(["hard-bbq-sauce", "keto-ketchup"]);
        rows[0].Modes["vector"].Ndcg5.ShouldBe(0.631);
        // Nothing is relevant to a 'none' query, so it has results but no score.
        rows[1].Modes["vector"].Ranked.ShouldBe(["hard-bbq-sauce"]);
        rows[1].Modes["vector"].Ndcg5.ShouldBeNull();
    }
}
