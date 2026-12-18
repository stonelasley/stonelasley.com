using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using StoneLasley.Application.Common.Interfaces;

namespace StoneLasley.Api.FunctionalTests;

/// <summary>
/// Hybrid search and leg selection on the in-process vector index, with a concept embedder so the two legs can
/// match different Posts. Runs everywhere, fork PRs included.
/// </summary>
public class HybridSearchTests
{
    private static ApiFactory Api() =>
        new ApiFactory().WithServices(services => services.AddSingleton<IEmbedder, ConceptEmbedder>());

    private static Task<SearchResponse?> SearchAsync(HttpClient client, string query, string? mode = null) =>
        client.GetFromJsonAsync<SearchResponse>($"/search?q={Uri.EscapeDataString(query)}" + (mode is null ? "" : $"&mode={mode}"));

    private static async Task<(string Keyword, string Vector)> IngestAsync(HttpClient client, string word)
    {
        var (keyword, vector) = (TestPosts.NewUlid(), TestPosts.NewUlid());
        // The keyword leg finds only the unique word; the vector leg finds the deadlift Post for "barbell".
        await Ingest.RunAsync(
            client,
            TestPosts.Markdown(keyword, TestPosts.NewSlug(), title: "Notes", body: $"A note that mentions {word} once."),
            TestPosts.Markdown(vector, TestPosts.NewSlug(), title: "Setup", body: "Hinge at the hips before the pull."));
        return (keyword, vector);
    }

    [Test]
    public async Task Hybrid_fuses_both_legs_with_the_keyword_snippet_where_the_keyword_leg_matched()
    {
        await using var api = Api();
        using var client = api.CreateIngestClient();
        var word = "zq" + Guid.NewGuid().ToString("N")[..8];
        var (keyword, vector) = await IngestAsync(client, word);

        var search = await SearchAsync(client, $"{word} barbell");

        search.ShouldNotBeNull().Results.Select(r => r.Id).ShouldBe([keyword, vector], ignoreOrder: true);
        search.Results.Single(r => r.Id == keyword).Excerpt.ShouldContain(new HighlightPart(word, true));
        search.Results.Single(r => r.Id == vector).Excerpt.ShouldAllBe(p => !p.Match);
        search.Counts.Values.Sum().ShouldBe(2);
    }

    [Test]
    public async Task A_vector_hit_on_a_chunk_without_prose_shows_the_post_opening()
    {
        await using var api = Api();
        using var client = api.CreateIngestClient();
        var id = TestPosts.NewUlid();
        // Only the Sources chunk names a concept, and a list has no prose to quote.
        await Ingest.RunAsync(client, TestPosts.Markdown(id, TestPosts.NewSlug(), title: "Setup", body: "Brace before every pull.\n\n## Sources\n\n- A deadlift manual, 2019"));

        var search = await SearchAsync(client, "barbell");

        search.ShouldNotBeNull().Results.ShouldHaveSingleItem().Excerpt.ShouldBe([new HighlightPart("Brace before every pull.", false)]);
    }

    [Test]
    public async Task Each_mode_answers_with_its_own_leg()
    {
        await using var api = Api();
        using var client = api.CreateIngestClient();
        var word = "zq" + Guid.NewGuid().ToString("N")[..8];
        var (keyword, vector) = await IngestAsync(client, word);
        var query = $"{word} barbell";

        (await SearchAsync(client, query, "keyword")).ShouldNotBeNull().Results.Select(r => r.Id).ShouldBe([keyword]);
        (await SearchAsync(client, query, "vector")).ShouldNotBeNull().Results.Select(r => r.Id).ShouldContain(vector);
        (await SearchAsync(client, query, "vector"))!.Results.ShouldNotContain(r => r.Id == keyword);
        (await SearchAsync(client, query, "hybrid")).ShouldNotBeNull().Results.Count.ShouldBe(2);
    }

    [Test]
    public async Task The_leg_selection_setting_switches_the_default_mode_without_code_changes()
    {
        await using var api = Api().WithSetting("Search:Mode", "Keyword");
        using var client = api.CreateIngestClient();
        var word = "zq" + Guid.NewGuid().ToString("N")[..8];
        var (keyword, _) = await IngestAsync(client, word);

        var search = await SearchAsync(client, $"{word} barbell");

        search.ShouldNotBeNull().Results.Select(r => r.Id).ShouldBe([keyword]);
    }

    [Test]
    public async Task An_off_topic_query_returns_nothing_in_hybrid_mode()
    {
        await using var api = Api();
        using var client = api.CreateIngestClient();
        await IngestAsync(client, "zq" + Guid.NewGuid().ToString("N")[..8]);

        var search = await SearchAsync(client, "xylophone zeppelin quasar");

        search.ShouldNotBeNull().Results.ShouldBeEmpty();
    }

    [Test]
    public async Task A_post_with_every_word_stays_ahead_of_one_that_both_legs_found()
    {
        var (first, second) = ("zq" + Guid.NewGuid().ToString("N")[..8], "zq" + Guid.NewGuid().ToString("N")[..8]);
        await using var api = new ApiFactory().WithServices(services => services.AddSingleton<IEmbedder>(new LeadEmbedder(first)));
        using var client = api.CreateIngestClient();
        var (some, every) = (TestPosts.NewUlid(), TestPosts.NewUlid());
        // The vector leg finds `some` (its chunk starts with the query's first word) but not `every`, so fusion
        // alone would put `some` first.
        await Ingest.RunAsync(
            client,
            TestPosts.Markdown(some, TestPosts.NewSlug(), title: $"{first} notes", body: $"More on {first}."),
            TestPosts.Markdown(every, TestPosts.NewSlug(), title: "Notes", body: $"A note on {first} and {second}."));

        var search = await SearchAsync(client, $"{first} {second}");

        search.ShouldNotBeNull().Results.Select(r => r.Id).ShouldBe([every, some]);
    }

    /// <summary>Points texts that start with <paramref name="lead"/> one way and the rest another.</summary>
    private sealed class LeadEmbedder(string lead) : IEmbedder
    {
        public Task<IReadOnlyList<float[]>> EmbedAsync(IReadOnlyList<string> texts, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<float[]>>([.. texts.Select(text =>
            {
                var vector = new float[768];
                vector[text.StartsWith(lead, StringComparison.Ordinal) ? 0 : 1] = 1;
                return vector;
            })]);
    }

    [Test]
    public async Task Hybrid_runs_the_keyword_leg_while_the_query_is_embedded()
    {
        // Each leg is a Worker round trip, so waiting for the embedding before the keyword leg adds one to every search.
        var gate = new KeywordGate();
        await using var api = new ApiFactory().WithServices(services =>
        {
            var d1 = services.Last(s => s.ServiceType == typeof(ID1Database));
            services.AddTransient<ID1Database>(provider => new SignallingD1((ID1Database)d1.ImplementationFactory!(provider), gate));
            services.AddSingleton<IEmbedder>(new GatedEmbedder(gate));
        });
        using var client = api.CreateIngestClient();
        var word = "zq" + Guid.NewGuid().ToString("N")[..8];
        var (keyword, _) = await IngestAsync(client, word);
        gate.Arm();

        var search = await SearchAsync(client, $"{word} barbell");

        search.ShouldNotBeNull().Results.Select(r => r.Id).ShouldContain(keyword);
    }

    /// <summary>Once armed, holds back embeddings until the keyword leg has queried D1.</summary>
    private sealed class KeywordGate
    {
        private TaskCompletionSource? _queried;

        public void Arm() => _queried = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public void Saw(string sql)
        {
            if (sql.Contains("posts_fts MATCH", StringComparison.Ordinal))
            {
                _queried?.TrySetResult();
            }
        }

        public Task WaitAsync(CancellationToken cancellationToken) =>
            _queried?.Task.WaitAsync(TimeSpan.FromSeconds(5), cancellationToken) ?? Task.CompletedTask;
    }

    private sealed class GatedEmbedder(KeywordGate gate) : IEmbedder
    {
        private readonly ConceptEmbedder _concepts = new();

        public async Task<IReadOnlyList<float[]>> EmbedAsync(IReadOnlyList<string> texts, CancellationToken cancellationToken)
        {
            await gate.WaitAsync(cancellationToken);
            return await _concepts.EmbedAsync(texts, cancellationToken);
        }
    }

    private sealed class SignallingD1(ID1Database inner, KeywordGate gate) : ID1Database
    {
        public Task<IReadOnlyList<JsonElement>> QueryAsync(string sql, IReadOnlyList<object?>? parameters = null, CancellationToken cancellationToken = default)
        {
            gate.Saw(sql);
            return inner.QueryAsync(sql, parameters, cancellationToken);
        }

        public Task BatchAsync(IReadOnlyList<D1Statement> statements, CancellationToken cancellationToken = default) =>
            inner.BatchAsync(statements, cancellationToken);
    }

    [Test]
    public async Task An_unknown_mode_is_rejected()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateClient();

        (await client.GetAsync("/search?q=x&mode=semantic")).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await client.GetAsync("/search?q=x&mode=1")).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }
}
