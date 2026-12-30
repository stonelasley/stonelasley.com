using System.Net;
using System.Net.Http.Json;
using System.Text;
using Microsoft.Extensions.DependencyInjection;
using StoneLasley.Infrastructure.Hevy;

namespace StoneLasley.Api.FunctionalTests;

/// <summary>The current split, read from Hevy through its real adapter, with a stub standing in for api.hevyapp.com.</summary>
[NonParallelizable] // every test writes the same cached split
public class HevyTests
{
    private const string ApiKey = "hevy-functional-test-key";

    private sealed record SetResponse(string Type, int? Reps, int? RepsTo, int? DurationSeconds, int? DistanceMeters);

    private sealed record ExerciseResponse(string Name, int? Superset, int? RestSeconds, IReadOnlyList<SetResponse> Sets);

    private sealed record RoutineResponse(string Id, string Title, IReadOnlyList<ExerciseResponse> Exercises);

    private sealed record SplitResponse(DateTimeOffset? SyncedAt, IReadOnlyList<RoutineResponse> Routines);

    /// <summary>Answers each path and query with its JSON, and 401 without the key.</summary>
    private sealed class StubHevy : HttpMessageHandler
    {
        public Dictionary<string, string> Pages { get; } = new()
        {
            ["/v1/routine_folders?page=1&pageSize=10"] = """{"page":1,"page_count":2,"routine_folders":[{"id":1,"index":0,"title":"Client: Alex"}]}""",
            ["/v1/routine_folders?page=2&pageSize=10"] = """{"page":2,"page_count":2,"routine_folders":[{"id":2,"index":1,"title":"current split "}]}""",
            ["/v1/routines?page=1&pageSize=10"] = """
                {"page":1,"page_count":2,"routines":[
                  {"id":"push","title":"Push","folder_id":2,"exercises":[
                    {"index":1,"title":"Plank","notes":null,"superset_id":null,"rest_seconds":null,"sets":[
                      {"index":0,"type":"normal","weight_kg":null,"reps":null,"rep_range":null,"distance_meters":null,"duration_seconds":45}]},
                    {"index":0,"title":"Bench Press (Barbell)","notes":"left shoulder is sore","superset_id":0,"rest_seconds":120,"sets":[
                      {"index":0,"type":"warmup","weight_kg":61.5,"reps":12,"distance_meters":null,"duration_seconds":null},
                      {"index":1,"type":"normal","weight_kg":102.5,"reps":null,"rep_range":{"start":8,"end":12}}]}]},
                  {"id":"alex","title":"Alex day 1","folder_id":1,"exercises":[]},
                  {"id":"loose","title":"Not in a folder","folder_id":null,"exercises":[]}]}
                """,
            ["/v1/routines?page=2&pageSize=10"] = """{"page":2,"page_count":2,"routines":[{"id":"pull","title":"Pull","folder_id":2,"exercises":[]}]}""",
        };

        public int Requests { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Requests++;
            var allowed = request.Headers.TryGetValues("api-key", out var keys) && keys.Single() == ApiKey;
            return Task.FromResult(!allowed
                ? new HttpResponseMessage(HttpStatusCode.Unauthorized)
                : Pages.TryGetValue(request.RequestUri!.PathAndQuery, out var json)
                    ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") }
                    : new HttpResponseMessage(HttpStatusCode.NotFound));
        }
    }

    private static ApiFactory Api(StubHevy hevy, string apiKey = ApiKey) =>
        new ApiFactory()
            .WithSetting("Hevy:ApiKey", apiKey)
            .WithServices(services => services.AddHttpClient(HevyOptions.HttpClientName).ConfigurePrimaryHttpMessageHandler(() => hevy));

    private static async Task<HttpResponseMessage> SyncAsync(ApiFactory api)
    {
        using var admin = api.CreateAdminClient();
        return await admin.PostAsync("/admin/hevy/sync", null);
    }

    private static async Task<SplitResponse> SplitAsync(ApiFactory api)
    {
        using var reader = api.CreateClient();
        return (await reader.GetFromJsonAsync<SplitResponse>("/workouts/split")).ShouldNotBeNull();
    }

    [SetUp]
    public async Task ForgetTheSplit()
    {
        using var worker = Testing.WorkerClient();
        (await worker.PostAsJsonAsync("/d1/query", new { sql = "DELETE FROM meta WHERE key = 'hevy_split'" })).EnsureSuccessStatusCode();
    }

    [Test]
    public async Task Sync_caches_only_the_current_folders_routines_and_revalidates_the_site()
    {
        await using var api = Api(new StubHevy());

        (await SyncAsync(api)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        api.Revalidator.Calls.ShouldBe(1);
        var split = await SplitAsync(api);
        split.SyncedAt.ShouldNotBeNull();
        split.Routines.Select(routine => routine.Title).ShouldBe(["Push", "Pull"]);
        var exercises = split.Routines[0].Exercises;
        exercises.Select(exercise => exercise.Name).ShouldBe(["Bench Press (Barbell)", "Plank"]); // by index
        exercises[0].Superset.ShouldBe(0);
        exercises[0].RestSeconds.ShouldBe(120);
        exercises[0].Sets.ShouldBe([new SetResponse("warmup", 12, null, null, null), new SetResponse("normal", 8, 12, null, null)]);
        exercises[1].Sets.ShouldBe([new SetResponse("normal", null, null, 45, null)]);
    }

    [Test]
    public async Task Routines_numbered_in_their_titles_come_in_that_order_then_the_rest()
    {
        var hevy = new StubHevy();
        static string Routine(string title) => $$"""{"id":"{{title}}","title":"{{title}}","folder_id":2,"exercises":[]}""";
        hevy.Pages["/v1/routines?page=1&pageSize=10"] =
            $$"""{"page":1,"page_count":1,"routines":[{{string.Join(",", new[] { "10 Abs", "Cardio", "2 Mon · Back", "Arms", "1 Sun · Quads" }.Select(Routine))}}]}""";
        await using var api = Api(hevy);

        (await SyncAsync(api)).EnsureSuccessStatusCode();

        (await SplitAsync(api)).Routines.Select(routine => routine.Title).ShouldBe(["1 Sun · Quads", "2 Mon · Back", "10 Abs", "Cardio", "Arms"]);
    }

    [Test]
    public async Task Zero_reps_is_no_target()
    {
        var hevy = new StubHevy();
        hevy.Pages["/v1/routines?page=1&pageSize=10"] =
            """{"page":1,"page_count":1,"routines":[{"id":"a","title":"A","folder_id":2,"exercises":[{"index":0,"title":"Raise","sets":[{"index":0,"type":"normal","reps":0}]}]}]}""";
        await using var api = Api(hevy);

        (await SyncAsync(api)).EnsureSuccessStatusCode();

        (await SplitAsync(api)).Routines[0].Exercises[0].Sets.ShouldBe([new SetResponse("normal", null, null, null, null)]);
    }

    [Test]
    public async Task Weights_and_notes_are_never_served()
    {
        await using var api = Api(new StubHevy());
        (await SyncAsync(api)).EnsureSuccessStatusCode();

        using var reader = api.CreateClient();
        var body = await reader.GetStringAsync("/workouts/split");

        body.ShouldContain("Bench Press");
        body.ShouldNotContain("shoulder");
        body.ShouldNotContain("102.5");
    }

    [Test]
    public async Task Without_a_key_the_sync_says_so_and_calls_nothing()
    {
        var hevy = new StubHevy();
        await using var api = Api(hevy, apiKey: "");

        var response = await SyncAsync(api);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await response.Content.ReadAsStringAsync()).ShouldContain("No Hevy API key");
        hevy.Requests.ShouldBe(0);
        (await SplitAsync(api)).Routines.ShouldBeEmpty();
    }

    [Test]
    public async Task A_missing_folder_or_a_failed_call_keeps_the_last_split()
    {
        var hevy = new StubHevy();
        await using var api = Api(hevy);
        (await SyncAsync(api)).EnsureSuccessStatusCode();

        hevy.Pages["/v1/routine_folders?page=2&pageSize=10"] = """{"page":2,"page_count":2,"routine_folders":[]}""";
        var response = await SyncAsync(api);
        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await response.Content.ReadAsStringAsync()).ShouldNotContain("Alex");

        hevy.Pages.Clear();
        (await SyncAsync(api)).StatusCode.ShouldBe(HttpStatusCode.InternalServerError);
        (await SplitAsync(api)).Routines.Count.ShouldBe(2);
    }

    [Test]
    public async Task Sync_needs_the_admin_token()
    {
        await using var api = Api(new StubHevy());
        using var client = api.CreateClient();

        (await client.PostAsync("/admin/hevy/sync", null)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }
}
