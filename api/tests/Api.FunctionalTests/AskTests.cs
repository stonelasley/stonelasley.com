using System.Net;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.DependencyInjection;
using StoneLasley.Application.Ask;
using StoneLasley.Application.Common.Interfaces;

namespace StoneLasley.Api.FunctionalTests;

public sealed record AskSourceResponse(int Number, string Title, string Url);

public sealed record AskResponse(string Answer, IReadOnlyList<AskSourceResponse> Sources);

/// <summary>
/// Ask's contract (#30), with a scripted model at the Workers AI port so each test sets the reply and reads the prompt.
/// Words are unique per test, so nothing another test ingested is retrieved.
/// </summary>
public partial class AskTests
{
    private const string Refusal = "I couldn't find that on this site.";

    private static string Word() => "zq" + Guid.NewGuid().ToString("N")[..10];

    private static ApiFactory Api(ScriptedModel model, IEmbedder? embedder = null) =>
        new ApiFactory().WithServices(services =>
        {
            services.AddSingleton<ITextGenerator>(model);
            if (embedder is not null)
            {
                services.AddSingleton(embedder);
            }
        });

    private static async Task<HttpResponseMessage> AskAsync(HttpClient client, string question, string? visitor = null, string? ip = null)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/ask") { Content = JsonContent.Create(new { question }) };
        if (visitor is not null)
        {
            request.Headers.Add("X-Visitor-Ip", visitor);
        }
        if (ip is not null)
        {
            request.Headers.Add("X-Forwarded-For", ip);
        }
        return await client.SendAsync(request);
    }

    private static async Task<AskResponse> AnswerAsync(HttpClient client, string question)
    {
        using var response = await AskAsync(client, question);
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return (await response.Content.ReadFromJsonAsync<AskResponse>())!;
    }

    [Test]
    public async Task An_answer_cites_its_source_and_links_it_to_the_post()
    {
        var model = new ScriptedModel("Squat below parallel [1].");
        await using var api = Api(model);
        using var client = api.CreateIngestClient();
        var (word, slug) = (Word(), TestPosts.NewSlug());
        await Ingest.RunAsync(client, TestPosts.Markdown(TestPosts.NewUlid(), slug, title: "Squat notes", area: "training", body: $"## Depth\n\nSquat to {word} depth."));

        var answer = await AnswerAsync(client, $"how deep is a {word} squat");

        answer.Answer.ShouldBe("Squat below parallel [1].");
        answer.Sources.ShouldBe([new AskSourceResponse(1, "Squat notes", $"/training/{slug}")]);
    }

    [Test]
    public async Task The_prompt_holds_only_the_retrieved_chunks_numbered_and_never_a_private_post()
    {
        var model = new ScriptedModel("Yes [1].");
        await using var api = Api(model);
        using var client = api.CreateIngestClient();
        var word = Word();
        await Ingest.RunAsync(
            client,
            TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug(), title: "Public notes", body: $"## Setup\n\nThe {word} setup is public."),
            TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug(), title: "Client notes", area: "training", audience: "clients", body: $"The {word} plan is private."),
            TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug(), title: "Other notes", body: "Nothing about it."));

        await AnswerAsync(client, $"what is the {word} setup");

        var conversation = model.Conversations.ShouldHaveSingleItem();
        conversation[0].ShouldBe(new ChatMessage("system", Asker.Instructions));
        conversation[1].ShouldBe(new ChatMessage("user", $"Sources:\n\n[1] Public notes — Setup\n\nThe {word} setup is public.\n\nQuestion: what is the {word} setup\n\n{Asker.Reminder}"));
    }

    [Test]
    public async Task A_post_only_the_keyword_leg_finds_gives_its_chunk_with_the_questions_words()
    {
        var model = new ScriptedModel("Soak them [1].");
        await using var api = Api(model);
        using var client = api.CreateIngestClient();
        var word = Word();
        await Ingest.RunAsync(
            client,
            TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug(), title: "Oats", area: "training", body: $"## Intro\n\nA quick {word} breakfast.\n\n## Method\n\nSoak the {word} oats overnight in milk."));

        await AnswerAsync(client, $"how long to soak {word} oats");

        model.Prompt.ShouldContain($"[1] Oats — Method\n\nSoak the {word} oats overnight in milk.");
        model.Prompt.ShouldNotContain("Intro");
    }

    [Test]
    public async Task A_post_the_vector_leg_finds_gives_its_best_chunk()
    {
        var model = new ScriptedModel("Hinge first [1].");
        // The concept embedder matches "barbell" to the deadlift chunk, which shares no word with the question.
        await using var api = Api(model, new ConceptEmbedder());
        using var client = api.CreateIngestClient();
        await Ingest.RunAsync(
            client,
            TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug(), title: "Setup", area: "training", body: "## Warm-up\n\nWalk for five minutes.\n\n## Pull\n\nHinge at the hips before the pull."));

        var answer = await AnswerAsync(client, "barbell");

        model.Prompt.ShouldContain("[1] Setup — Pull\n\nHinge at the hips before the pull.");
        answer.Sources.ShouldHaveSingleItem().Title.ShouldBe("Setup");
    }

    [Test]
    public async Task Citations_of_sources_the_model_was_not_given_are_dropped_and_the_rest_renumbered()
    {
        var model = new ScriptedModel("First [2]. Invented [7]. Both [1, 9].");
        await using var api = Api(model);
        using var client = api.CreateIngestClient();
        var word = Word();
        await Ingest.RunAsync(
            client,
            TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug(), title: "Alpha", body: $"## Note\n\nThe {word} alpha."),
            TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug(), title: "Beta", body: $"## Note\n\nThe {word} beta."));

        var answer = await AnswerAsync(client, word);

        answer.Answer.ShouldBe("First [1]. Invented. Both [2].");
        // The prompt's [2] is cited first, so it's the answer's [1].
        var prompted = SourceTitle().Matches(model.Prompt).ToDictionary(m => m.Groups["n"].Value, m => m.Groups["title"].Value);
        answer.Sources.Select(s => (s.Number, s.Title)).ShouldBe([(1, prompted["2"]), (2, prompted["1"])]);
    }

    [Test]
    public async Task A_question_nothing_matches_is_refused_without_calling_the_model()
    {
        var model = new ScriptedModel("Should never be asked [1].");
        await using var api = Api(model);
        using var client = api.CreateIngestClient();
        await Ingest.RunAsync(client, TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug(), body: $"The {Word()} notes."));

        var answer = await AnswerAsync(client, $"{Word()} {Word()}");

        answer.Answer.ShouldBe(Refusal);
        answer.Sources.ShouldBeEmpty();
        model.Conversations.ShouldBeEmpty();
    }

    [Test]
    public async Task An_answer_that_cites_no_source_is_a_refusal()
    {
        var model = new ScriptedModel("Probably three sets.");
        await using var api = Api(model);
        using var client = api.CreateIngestClient();
        var word = Word();
        await Ingest.RunAsync(client, TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug(), body: $"The {word} notes."));

        var answer = await AnswerAsync(client, word);

        answer.Answer.ShouldBe(Refusal);
        answer.Sources.ShouldBeEmpty();
        model.Conversations.Count.ShouldBe(1);
    }

    [Test]
    public async Task An_answer_that_cites_a_source_drops_a_refusal_line_the_model_added()
    {
        // What Granite wrote in the search eval once its prompt mentioned the refusal line last.
        var model = new ScriptedModel("Each serving has 1.6g of carbs [1]. I couldn't find that on this site.");
        await using var api = Api(model);
        using var client = api.CreateIngestClient();
        var word = Word();
        await Ingest.RunAsync(client, TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug(), body: $"The {word} notes."));

        var answer = await AnswerAsync(client, word);

        answer.Answer.ShouldBe("Each serving has 1.6g of carbs [1].");
        answer.Sources.Count.ShouldBe(1);
    }

    [TestCase("")]
    [TestCase("   ")]
    [TestCase(null)]
    public async Task An_empty_question_is_a_bad_request(string? question)
    {
        await using var api = Api(new ScriptedModel("Unused [1]."));
        using var client = api.CreateClient();

        using var response = await client.PostAsJsonAsync("/ask", new { question });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Questions_are_capped_at_300_characters()
    {
        await using var api = Api(new ScriptedModel("Unused [1]."));
        using var client = api.CreateClient();

        using var longest = await AskAsync(client, new string('q', 300));
        using var tooLong = await AskAsync(client, new string('q', 301));

        longest.StatusCode.ShouldBe(HttpStatusCode.OK);
        tooLong.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Each_visitor_the_site_names_has_their_own_rate_limit()
    {
        await using var api = Api(new ScriptedModel("Unused [1].")).WithSetting("Ask:PermitsPerMinute", "3");
        using var client = api.CreateClient();
        var question = Word();

        var statuses = new List<HttpStatusCode>();
        for (var i = 0; i < 4; i++)
        {
            using var response = await AskAsync(client, question, visitor: "198.51.100.1");
            statuses.Add(response.StatusCode);
        }
        using var other = await AskAsync(client, question, visitor: "198.51.100.2");

        statuses.ShouldBe([HttpStatusCode.OK, HttpStatusCode.OK, HttpStatusCode.OK, HttpStatusCode.TooManyRequests]);
        other.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Without_a_named_visitor_the_rate_limit_keys_on_the_callers_ip()
    {
        await using var api = Api(new ScriptedModel("Unused [1].")).WithSetting("Ask:PermitsPerMinute", "1");
        using var client = api.CreateClient();
        var question = Word();

        using var first = await AskAsync(client, question, ip: "203.0.113.7");
        using var second = await AskAsync(client, question, ip: "203.0.113.7");
        using var elsewhere = await AskAsync(client, question, ip: "203.0.113.8");

        first.StatusCode.ShouldBe(HttpStatusCode.OK);
        second.StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
        elsewhere.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Once_the_daily_budget_is_spent_the_model_is_not_called_but_refusals_still_answer()
    {
        var model = new ScriptedModel("Yes [1].");
        await using var api = Api(model).WithSetting("Ask:DailyLimit", "1");
        using var client = api.CreateIngestClient();
        var word = Word();
        await Ingest.RunAsync(client, TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug(), body: $"The {word} notes."));

        (await AnswerAsync(client, word)).Sources.Count.ShouldBe(1);
        using var spent = await AskAsync(client, word);
        var refused = await AnswerAsync(client, Word());

        spent.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        refused.Answer.ShouldBe(Refusal);
        model.Conversations.Count.ShouldBe(1);
    }

    [Test]
    public async Task The_fake_model_cites_the_first_source_by_title()
    {
        // E2E and local runs without Cloudflare answer from this fake (Ask:Fake), so its answer is part of the contract.
        await using var api = new ApiFactory();
        using var client = api.CreateIngestClient();
        var (word, slug) = (Word(), TestPosts.NewSlug());
        await Ingest.RunAsync(client, TestPosts.Markdown(TestPosts.NewUlid(), slug, title: "Bench notes", area: "training", body: $"## Grip\n\nA {word} grip."));

        var answer = await AnswerAsync(client, word);

        answer.Answer.ShouldBe("Bench notes covers this [1].");
        answer.Sources.ShouldBe([new AskSourceResponse(1, "Bench notes", $"/training/{slug}")]);
    }

    [GeneratedRegex(@"^\[(?<n>\d+)\] (?<title>.+?) — ", RegexOptions.Multiline)]
    private static partial Regex SourceTitle();

    /// <summary>Stands in for Workers AI with a fixed reply, and keeps every conversation it was sent.</summary>
    public sealed class ScriptedModel(string reply) : ITextGenerator
    {
        private readonly Lock _lock = new();

        public List<IReadOnlyList<ChatMessage>> Conversations { get; } = [];

        /// <summary>The user turn of the only conversation.</summary>
        public string Prompt => Conversations.ShouldHaveSingleItem()[^1].Content;

        public Task<string> GenerateAsync(IReadOnlyList<ChatMessage> messages, int maxTokens, CancellationToken cancellationToken)
        {
            lock (_lock)
            {
                Conversations.Add(messages);
            }
            return Task.FromResult(reply);
        }
    }
}
