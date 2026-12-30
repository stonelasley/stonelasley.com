using System.Net;
using System.Net.Http.Json;

namespace StoneLasley.Api.FunctionalTests;

public sealed record InviteResponse(string ClientId, string Link, string ExpiresAt);

public sealed record SignedIn(string Session, string ClientName, int MaxAgeSeconds);

/// <summary>
/// Clients and Private Posts. Each test declares its own made-up Clients, since every ingest
/// replaces the clients file.
/// </summary>
public class AccessTests
{
    internal static string Clients(params (string Id, string Name)[] clients) =>
        string.Join('\n', clients.Select(c => $"- id: {c.Id}\n  name: {c.Name}"));

    internal const string Password = "correct horse";

    // Unique per test: D1 is shared, and an email has at most one login.
    internal static string NewEmail() => $"client-{Guid.NewGuid():N}@example.com";

    /// <summary>The token of a new invite link for the Client.</summary>
    internal static async Task<string> InviteAsync(ApiFactory api, string clientId)
    {
        using var admin = api.CreateAdminClient();
        var response = await admin.PostAsync($"/admin/clients/{clientId}/invites", null);
        response.EnsureSuccessStatusCode();
        return TokenOf((await response.Content.ReadFromJsonAsync<InviteResponse>())!.Link);
    }

    internal static string TokenOf(string link) => link.Split("#invite=")[1];

    internal static Task<HttpResponseMessage> SetUpAsync(HttpClient client, string token, string email, string password = Password, string turnstile = "ok") =>
        client.PostAsJsonAsync("/access/setup", new { token, email, password, turnstileToken = turnstile });

    internal static Task<HttpResponseMessage> SignInAsync(HttpClient client, string email, string password = Password, string turnstile = "ok", string ip = "203.0.113.7")
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/access/sign-in") { Content = JsonContent.Create(new { email, password, turnstileToken = turnstile }) };
        request.Headers.Add("X-Forwarded-For", ip);
        return client.SendAsync(request);
    }

    internal static async Task<SignedIn> SignedInAsync(HttpResponseMessage response)
    {
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return (await response.Content.ReadFromJsonAsync<SignedIn>())!;
    }

    /// <summary>A session for the Client, from a login set up now.</summary>
    private static async Task<string> SessionAsync(ApiFactory api, HttpClient client, string clientId) =>
        (await SignedInAsync(await SetUpAsync(client, await InviteAsync(api, clientId), NewEmail()))).Session;

    private static Task<HttpResponseMessage> ReadAsync(HttpClient client, string slug, string? session)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, $"/areas/training/posts/{slug}");
        if (session is not null)
        {
            request.Headers.Add("X-Access-Session", session);
        }
        return client.SendAsync(request);
    }

    internal sealed record Corpus(string Alex, string Sam, string Shared, string AlexOnly, string SamOnly);

    internal static async Task<Corpus> IngestCorpusAsync(ApiFactory api)
    {
        using var ingest = api.CreateIngestClient();
        var (alex, sam) = (TestPosts.NewUlid(), TestPosts.NewUlid());
        var corpus = new Corpus(alex, sam, TestPosts.NewSlug("shared"), TestPosts.NewSlug("alex"), TestPosts.NewSlug("sam"));
        await Ingest.RunWithClientsAsync(
            ingest,
            Clients((alex, "Alex Example"), (sam, "Sam Sample")),
            TestPosts.Markdown(TestPosts.NewUlid(), corpus.Shared, title: "Library", area: "training", audience: "clients"),
            TestPosts.Markdown(TestPosts.NewUlid(), corpus.AlexOnly, title: "Alex plan", area: "training", audience: alex),
            TestPosts.Markdown(TestPosts.NewUlid(), corpus.SamOnly, title: "Sam plan", area: "training", audience: sam));
        return corpus;
    }

    [Test]
    public async Task Private_posts_are_never_served_without_a_session()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateClient();
        var corpus = await IngestCorpusAsync(api);

        (await ReadAsync(client, corpus.Shared, null)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await ReadAsync(client, corpus.AlexOnly, null)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        var listed = await client.GetFromJsonAsync<List<PostSummaryResponse>>("/areas/training/posts");
        listed.ShouldNotBeNull().ShouldNotContain(p => p.Slug == corpus.Shared || p.Slug == corpus.AlexOnly);
        var latest = await client.GetFromJsonAsync<List<PostSummaryResponse>>("/posts/latest?limit=50");
        latest.ShouldNotBeNull().ShouldNotContain(p => p.Slug == corpus.Shared || p.Slug == corpus.AlexOnly);
        var search = await client.GetFromJsonAsync<SearchResponse>("/search?q=plan library");
        search.ShouldNotBeNull().Results.ShouldBeEmpty();
    }

    [Test]
    public async Task A_login_reads_the_shared_library_and_the_clients_own_posts_and_never_another_clients()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateClient();
        var corpus = await IngestCorpusAsync(api);
        var session = await SessionAsync(api, client, corpus.Alex);

        (await ReadAsync(client, corpus.Shared, session)).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await ReadAsync(client, corpus.AlexOnly, session)).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await ReadAsync(client, corpus.SamOnly, session)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task A_post_for_several_clients_opens_for_each_of_them_and_nobody_else()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateClient();
        using var ingest = api.CreateIngestClient();
        var (alex, sam, kim) = (TestPosts.NewUlid(), TestPosts.NewUlid(), TestPosts.NewUlid());
        var slug = TestPosts.NewSlug("both");
        await Ingest.RunWithClientsAsync(
            ingest,
            Clients((alex, "Alex Example"), (sam, "Sam Sample"), (kim, "Kim Third")),
            TestPosts.Markdown(TestPosts.NewUlid(), slug, area: "training", audience: $"[{sam}, {alex}]"));

        (await ReadAsync(client, slug, await SessionAsync(api, client, alex))).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await ReadAsync(client, slug, await SessionAsync(api, client, sam))).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await ReadAsync(client, slug, await SessionAsync(api, client, kim))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await ReadAsync(client, slug, null)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Ingest_rejects_a_list_naming_an_unknown_client()
    {
        await using var api = new ApiFactory();
        using var ingest = api.CreateIngestClient();
        var (id, known, unknown) = (TestPosts.NewUlid(), TestPosts.NewUlid(), TestPosts.NewUlid());
        var markdown = TestPosts.Markdown(id, TestPosts.NewSlug(), audience: $"[{known}, {unknown}]");
        var manifest = await Ingest.ManifestAsync(ingest, Ingest.ById(markdown), clients: Clients((known, "Someone")));

        var upload = await Ingest.UploadAsync(ingest, manifest.RunId, id, markdown);

        upload.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await upload.Content.ReadAsStringAsync()).ShouldContain($"{unknown} is not a declared Client");
    }

    [Test]
    public async Task Sign_in_is_rate_limited_per_ip()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateClient();

        var statuses = new List<HttpStatusCode>();
        for (var i = 0; i < 12; i++)
        {
            statuses.Add((await SignInAsync(client, "nobody@example.com", ip: "198.51.100.1")).StatusCode);
        }
        var otherIp = await SignInAsync(client, "nobody@example.com", ip: "198.51.100.2");

        statuses.ShouldContain(HttpStatusCode.TooManyRequests);
        otherIp.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task The_attempt_rate_limit_is_a_setting()
    {
        await using var api = new ApiFactory().WithSetting("Access:AttemptsPerMinute", "20");
        using var client = api.CreateClient();

        var statuses = new List<HttpStatusCode>();
        for (var i = 0; i < 12; i++)
        {
            statuses.Add((await SignInAsync(client, "nobody@example.com", ip: "198.51.100.3")).StatusCode);
        }

        statuses.ShouldAllBe(status => status == HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Revoking_access_takes_effect_on_the_next_read()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateClient();
        var corpus = await IngestCorpusAsync(api);
        var session = await SessionAsync(api, client, corpus.Alex);
        (await ReadAsync(client, corpus.AlexOnly, session)).StatusCode.ShouldBe(HttpStatusCode.OK);

        using (var admin = api.CreateAdminClient())
        {
            (await admin.DeleteAsync($"/admin/clients/{corpus.Alex}/access")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        }

        (await ReadAsync(client, corpus.AlexOnly, session)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task A_forged_session_reads_nothing()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateClient();
        var corpus = await IngestCorpusAsync(api);
        var session = await SessionAsync(api, client, corpus.Alex);

        var forged = session[..^4] + (session[^4..] == "AAAA" ? "BBBB" : "AAAA");

        (await ReadAsync(client, corpus.AlexOnly, forged)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await ReadAsync(client, corpus.AlexOnly, "garbage")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [TestCase(null)]
    [TestCase("not-the-admin-token")]
    [TestCase(ApiFactory.IngestToken)]
    public async Task Admin_endpoints_require_the_admin_token(string? token)
    {
        await using var api = new ApiFactory();
        using var client = api.CreateClient();
        if (token is not null)
        {
            client.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token);
        }
        var clientId = TestPosts.NewUlid();

        (await client.PostAsync($"/admin/clients/{clientId}/invites", null)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await client.DeleteAsync($"/admin/clients/{clientId}/access")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Ingest_rejects_a_post_for_an_unknown_client()
    {
        await using var api = new ApiFactory();
        using var ingest = api.CreateIngestClient();
        var id = TestPosts.NewUlid();
        var markdown = TestPosts.Markdown(id, TestPosts.NewSlug(), audience: TestPosts.NewUlid());
        var manifest = await Ingest.ManifestAsync(ingest, Ingest.ById(markdown), clients: Clients((TestPosts.NewUlid(), "Someone")));

        var upload = await Ingest.UploadAsync(ingest, manifest.RunId, id, markdown);

        upload.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await upload.Content.ReadAsStringAsync()).ShouldContain("is not a declared Client");
    }

    [Test]
    public async Task A_bad_clients_file_fails_the_manifest()
    {
        await using var api = new ApiFactory();
        using var ingest = api.CreateIngestClient();

        var response = await ingest.PostAsJsonAsync("/ingest/manifest", new { posts = new Dictionary<string, string>(), clients = "- id: nope\n  name: X" });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadAsStringAsync()).ShouldContain("'id' must be a ULID");
    }

    [Test]
    public async Task The_rate_limit_keys_on_the_hop_our_ingress_added_not_what_the_caller_sent()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateClient();

        var statuses = new List<HttpStatusCode>();
        for (var i = 0; i < 12; i++)
        {
            // A spoofed left-most entry changes every time; the right-most (ours) doesn't.
            statuses.Add((await SignInAsync(client, "nobody@example.com", ip: $"10.0.0.{i}, 198.51.100.9")).StatusCode);
        }

        statuses.ShouldContain(HttpStatusCode.TooManyRequests);
    }

    public sealed record YourContent(string ClientName, IReadOnlyList<PostSummaryResponse> Posts);

    private static Task<HttpResponseMessage> YourContentAsync(HttpClient client, string? session)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, "/access/posts");
        if (session is not null)
        {
            request.Headers.Add("X-Access-Session", session);
        }
        return client.SendAsync(request);
    }

    [Test]
    public async Task Your_content_lists_the_shared_library_and_the_clients_own_posts_only()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateClient();
        using (var ingest = api.CreateIngestClient())
        {
            var (alex, sam) = (TestPosts.NewUlid(), TestPosts.NewUlid());
            await Ingest.RunWithClientsAsync(
                ingest,
                Clients((alex, "Alex Example"), (sam, "Sam Sample")),
                TestPosts.Markdown(TestPosts.NewUlid(), "library", title: "Library", area: "training", audience: "clients", date: "2026-09-01"),
                TestPosts.Markdown(TestPosts.NewUlid(), "alex-plan", title: "Alex plan", area: "training", audience: alex, date: "2026-09-02"),
                TestPosts.Markdown(TestPosts.NewUlid(), "sam-plan", title: "Sam plan", area: "training", audience: sam),
                TestPosts.Markdown(TestPosts.NewUlid(), "public-post", title: "Public", area: "training"));
            var session = await SessionAsync(api, client, alex);

            var response = await YourContentAsync(client, session);

            response.StatusCode.ShouldBe(HttpStatusCode.OK);
            var mine = await response.Content.ReadFromJsonAsync<YourContent>();
            mine.ShouldNotBeNull().ClientName.ShouldBe("Alex Example");
            mine.Posts.Select(p => p.Title).ShouldBe(["Alex plan", "Library"]);
        }
    }

    [TestCase(null)]
    [TestCase("garbage")]
    public async Task Your_content_needs_a_live_session(string? session)
    {
        await using var api = new ApiFactory();
        using var client = api.CreateClient();

        (await YourContentAsync(client, session)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }
}
