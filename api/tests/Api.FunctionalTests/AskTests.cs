using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using StoneLasley.Application.Common.Interfaces;

namespace StoneLasley.Api.FunctionalTests;

public sealed record AskSourceResponse(int Number, string Id, string Title, string Slug, string Area);

public sealed record AskResponse(string Question, bool Answered, string? Answer, IReadOnlyList<AskSourceResponse> Sources);

/// <summary>
/// "Ask my site" end to end on the in-process vector fake, with a scripted model at the answer port. The rate
/// limit is the real Worker's binding, simulated by wrangler dev.
/// </summary>
public class AskTests
{
    private static ApiFactory Api(ScriptedAnswerModel model) =>
        new ApiFactory().WithServices(services => services.AddSingleton<IAnswerModel>(model));

    // Each test asks as its own visitor, so the per-visitor limit never carries over between tests.
    private static Task<HttpResponseMessage> AskAsync(HttpClient client, string question, string? area = null, string? visitor = null)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/ask") { Content = JsonContent.Create(new { question, area }) };
        request.Headers.Add("X-Visitor-Ip", visitor ?? $"203.0.113.{Random.Shared.Next(1, 255)}-{Guid.NewGuid():N}");
        return client.SendAsync(request);
    }

    [Test]
    public async Task A_question_is_answered_from_the_matching_post_and_cites_it()
    {
        var model = new ScriptedAnswerModel("Cold-proof the dough overnight in the fridge [1].");
        await using var api = Api(model);
        using var client = api.CreateIngestClient();
        var (id, slug) = (TestPosts.NewUlid(), TestPosts.NewSlug());
        await Ingest.RunAsync(client, TestPosts.Markdown(id, slug, title: "Sourdough", area: "recipes",
            body: "## Proofing\n\nCold-proof the sourdough dough overnight in the fridge for a tangier crumb.", extra: TestPosts.RecipeCore));

        using var response = await AskAsync(client, "should sourdough dough cold-proof overnight in the fridge for a tangier crumb?");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var answer = (await response.Content.ReadFromJsonAsync<AskResponse>()).ShouldNotBeNull();
        answer.Answered.ShouldBeTrue();
        answer.Answer.ShouldBe("Cold-proof the dough overnight in the fridge [1].");
        answer.Sources.ShouldBe([new AskSourceResponse(1, id, "Sourdough", slug, "recipes")]);
        model.Prompts.Single().ShouldContain("Cold-proof the sourdough dough overnight in the fridge for a tangier crumb.");
    }

    [Test]
    public async Task A_concept_is_marked_as_one_for_the_model()
    {
        var model = new ScriptedAnswerModel("It's a Concept Stone imagined [1].");
        await using var api = Api(model);
        using var client = api.CreateIngestClient();
        await Ingest.RunAsync(client, TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug(), title: "Bronze Submariner Concept", area: "watches",
            body: "A bronze diver case that greens with patina in saltwater.", extra: TestPosts.ConceptCore()));

        using var response = await AskAsync(client, "a bronze diver case that greens with patina in saltwater?");

        (await response.Content.ReadFromJsonAsync<AskResponse>()).ShouldNotBeNull().Answered.ShouldBeTrue();
        model.Prompts.Single().ShouldContain("[1] (Concept) ");
    }

    [Test]
    public async Task A_question_no_post_is_close_to_is_refused_without_calling_the_model()
    {
        var model = new ScriptedAnswerModel("Anything [1].");
        await using var api = Api(model);
        using var client = api.CreateIngestClient();
        await Ingest.RunAsync(client, TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug(), title: "Bezel", area: "watches",
            body: "Unidirectional bezel insert with lume pip.", extra: TestPosts.WatchCore()));

        using var response = await AskAsync(client, "quarterly mortgage escrow paperwork deadlines");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var answer = (await response.Content.ReadFromJsonAsync<AskResponse>()).ShouldNotBeNull();
        answer.Answered.ShouldBeFalse();
        answer.Answer.ShouldBeNull();
        answer.Sources.ShouldBeEmpty();
        model.Prompts.ShouldBeEmpty();
    }

    [Test]
    public async Task A_visitor_past_ten_questions_a_minute_is_turned_away_and_others_are_not()
    {
        var model = new ScriptedAnswerModel("Anything [1].");
        await using var api = Api(model);
        using var client = api.CreateClient();
        var visitor = $"198.51.100.7-{Guid.NewGuid():N}";

        var statuses = new List<HttpStatusCode>();
        for (var i = 0; i < 11; i++)
        {
            using var response = await AskAsync(client, "anything at all", visitor: visitor);
            statuses.Add(response.StatusCode);
        }
        using var other = await AskAsync(client, "anything at all");

        statuses.Take(10).ShouldAllBe(status => status == HttpStatusCode.OK);
        statuses[10].ShouldBe(HttpStatusCode.TooManyRequests);
        other.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task A_question_the_model_is_too_busy_for_is_turned_away_as_too_many()
    {
        await using var api = new ApiFactory().WithServices(services => services.AddSingleton<IAnswerModel, BusyAnswerModel>());
        using var client = api.CreateIngestClient();
        await Ingest.RunAsync(client, TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug(), title: "Squat rack setup", area: "training",
            body: "Set the barbell rack hooks at mid-chest height before squatting."));

        using var response = await AskAsync(client, "set the barbell rack hooks at mid-chest height before squatting?");

        response.StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
    }

    [TestCase("")]
    [TestCase("   ")]
    [TestCase(null)]
    public async Task An_empty_question_is_rejected(string? question)
    {
        var model = new ScriptedAnswerModel("Anything [1].");
        await using var api = Api(model);
        using var client = api.CreateClient();

        using var response = await AskAsync(client, question!);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        model.Prompts.ShouldBeEmpty();
    }

    [Test]
    public async Task A_question_over_300_characters_is_rejected()
    {
        var model = new ScriptedAnswerModel("Anything [1].");
        await using var api = Api(model);
        using var client = api.CreateClient();

        using var response = await AskAsync(client, new string('a', 301));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        model.Prompts.ShouldBeEmpty();
    }

    [Test]
    public async Task A_citation_of_a_post_the_model_was_not_given_is_dropped()
    {
        var model = new ScriptedAnswerModel("Rack the barbell at chest height [1] [7].");
        await using var api = Api(model);
        using var client = api.CreateIngestClient();
        var id = TestPosts.NewUlid();
        await Ingest.RunAsync(client, TestPosts.Markdown(id, TestPosts.NewSlug(), title: "Squat rack setup", area: "training",
            body: "Set the barbell rack hooks at mid-chest height before squatting."));

        using var response = await AskAsync(client, "set the barbell rack hooks at mid-chest height before squatting?");

        var answer = (await response.Content.ReadFromJsonAsync<AskResponse>()).ShouldNotBeNull();
        answer.Answer.ShouldBe("Rack the barbell at chest height [1].");
        answer.Sources.Select(s => (s.Number, s.Id)).ShouldBe([(1, id)]);
    }

    [Test]
    public async Task A_grouped_citation_keeps_only_the_posts_the_model_was_given()
    {
        var model = new ScriptedAnswerModel("Rack the barbell at chest height [1, 4].");
        await using var api = Api(model);
        using var client = api.CreateIngestClient();
        var id = TestPosts.NewUlid();
        await Ingest.RunAsync(client, TestPosts.Markdown(id, TestPosts.NewSlug(), title: "Squat rack setup", area: "training",
            body: "Set the barbell rack hooks at mid-chest height before squatting."));

        using var response = await AskAsync(client, "set the barbell rack hooks at mid-chest height before squatting?");

        var answer = (await response.Content.ReadFromJsonAsync<AskResponse>()).ShouldNotBeNull();
        answer.Answer.ShouldBe("Rack the barbell at chest height [1].");
        answer.Sources.Select(s => s.Id).ShouldBe([id]);
    }

    [Test]
    public async Task A_marker_in_other_scripts_digits_is_not_a_citation()
    {
        var model = new ScriptedAnswerModel("Rack the barbell at chest height [١].");
        await using var api = Api(model);
        using var client = api.CreateIngestClient();
        await Ingest.RunAsync(client, TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug(), title: "Squat rack setup", area: "training",
            body: "Set the barbell rack hooks at mid-chest height before squatting."));

        using var response = await AskAsync(client, "set the barbell rack hooks at mid-chest height before squatting?");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await response.Content.ReadFromJsonAsync<AskResponse>()).ShouldNotBeNull().Answered.ShouldBeFalse();
    }

    [Test]
    public async Task A_draft_never_reaches_the_model()
    {
        var model = new ScriptedAnswerModel("Here it is [1].");
        await using var api = Api(model);
        using var client = api.CreateIngestClient();
        var publicId = TestPosts.NewUlid();
        // Preview ingests Drafts, so they're stored and embedded; only the read filter keeps them out.
        await Ingest.RunAsync(
            client,
            dryRun: false,
            includeDrafts: true,
            TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug(), title: "Tempo squats", area: "training", status: "draft",
                body: "Unreleased tempo squat protocol with four second eccentrics."),
            TestPosts.Markdown(publicId, TestPosts.NewSlug(), title: "Tempo squats basics", area: "training",
                body: "Tempo squats with slow eccentrics build control."));

        using var response = await AskAsync(client, "do tempo squats with slow eccentrics build control?");

        var answer = (await response.Content.ReadFromJsonAsync<AskResponse>()).ShouldNotBeNull();
        model.Prompts.Single().ShouldNotContain("Unreleased");
        answer.Sources.Select(source => source.Id).ShouldBe([publicId]);
    }

    [Test]
    public async Task An_empty_question_does_not_spend_the_visitors_limit()
    {
        var model = new ScriptedAnswerModel("Anything [1].");
        await using var api = Api(model);
        using var client = api.CreateClient();
        var visitor = $"198.51.100.9-{Guid.NewGuid():N}";

        for (var i = 0; i < 10; i++)
        {
            using var rejected = await AskAsync(client, "", visitor: visitor);
        }
        using var response = await AskAsync(client, "anything at all", visitor: visitor);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task An_answer_that_cites_no_post_is_refused()
    {
        var model = new ScriptedAnswerModel("Generally, most people deadlift twice a week.");
        await using var api = Api(model);
        using var client = api.CreateIngestClient();
        await Ingest.RunAsync(client, TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug(), title: "Deadlift frequency", area: "training",
            body: "Pull heavy deadlifts once a week and keep lighter hinge work on a second day."));

        using var response = await AskAsync(client, "pull heavy deadlifts once a week with lighter hinge work?");

        var answer = (await response.Content.ReadFromJsonAsync<AskResponse>()).ShouldNotBeNull();
        model.Prompts.Count.ShouldBe(1);
        answer.Answered.ShouldBeFalse();
        answer.Answer.ShouldBeNull();
        answer.Sources.ShouldBeEmpty();
    }

    [Test]
    public async Task A_private_post_never_reaches_the_model()
    {
        var model = new ScriptedAnswerModel("Here it is [1].");
        await using var api = Api(model);
        using var client = api.CreateIngestClient();
        const string secret = "Client macro split thirty forty thirty with refeed saturdays.";
        var publicId = TestPosts.NewUlid();
        await Ingest.RunAsync(
            client,
            TestPosts.Markdown(TestPosts.NewUlid(), TestPosts.NewSlug(), title: "Macro split", area: "training", audience: "clients", body: secret),
            TestPosts.Markdown(publicId, TestPosts.NewSlug(), title: "Macro split basics", area: "training",
                body: "A macro split with refeed days suits most cuts."));

        using var response = await AskAsync(client, "does a macro split with refeed days suit most cuts?");

        var answer = (await response.Content.ReadFromJsonAsync<AskResponse>()).ShouldNotBeNull();
        model.Prompts.Single().ShouldNotContain("thirty forty thirty");
        answer.Sources.Select(source => source.Id).ShouldBe([publicId]);
    }
}

/// <summary>Stands in for Azure OpenAI over its rate limit.</summary>
public sealed class BusyAnswerModel : IAnswerModel
{
    public Task<string> AnswerAsync(string instructions, string prompt, CancellationToken cancellationToken) =>
        throw new AnswerModelBusyException();
}

/// <summary>Stands in for Azure OpenAI at the answer port: records each prompt and replies with a fixed answer.</summary>
public sealed class ScriptedAnswerModel(string reply) : IAnswerModel
{
    private readonly List<string> _prompts = [];

    public IReadOnlyList<string> Prompts => _prompts;

    public Task<string> AnswerAsync(string instructions, string prompt, CancellationToken cancellationToken)
    {
        lock (_prompts)
        {
            _prompts.Add(prompt);
        }
        return Task.FromResult(reply);
    }
}
