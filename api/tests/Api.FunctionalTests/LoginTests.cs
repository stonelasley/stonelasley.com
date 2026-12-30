using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using static StoneLasley.Api.FunctionalTests.AccessTests;

namespace StoneLasley.Api.FunctionalTests;

/// <summary>Invites, the logins Clients set up from them, resets, and what only the owner can do (ADR 0010).</summary>
public class LoginTests
{
    private const string Code = "correct horse";
    private const string OwnerCode = "a longer owner code";

    private sealed record InviteResponse(string ClientId, string Link, string ExpiresAt);

    private sealed record SignedIn(string Session, string ClientName, int MaxAgeSeconds);

    private sealed record SetupProblem(string Error, int MinLength);

    private sealed record ClientRow(string Id, string Name, bool Owner, bool HasLogin, bool HasAccessCode, string? InviteExpiresAt);

    private sealed record PrivatePostRow(string? ClientId, string Title, string Slug);

    private sealed record ClientList(IReadOnlyList<ClientRow> Clients, IReadOnlyList<PrivatePostRow> Posts);

    private sealed class MovableClock : TimeProvider
    {
        private TimeSpan _ahead;

        public void Advance(TimeSpan by) => _ahead += by;

        public override DateTimeOffset GetUtcNow() => base.GetUtcNow() + _ahead;
    }

    private static string NewEmail() => $"client-{Guid.NewGuid():N}@example.com";

    private static string TokenOf(string link) => link.Split("#invite=")[1];

    private static async Task<string> InviteAsync(ApiFactory api, string clientId)
    {
        using var admin = api.CreateAdminClient();
        var response = await admin.PostAsync($"/admin/clients/{clientId}/invites", null);
        response.EnsureSuccessStatusCode();
        return TokenOf((await response.Content.ReadFromJsonAsync<InviteResponse>())!.Link);
    }

    private static Task<HttpResponseMessage> SetUpAsync(HttpClient client, string token, string email, string code = Code, string turnstile = "ok") =>
        client.PostAsJsonAsync("/access/setup", new { token, email, code, turnstileToken = turnstile });

    private static Task<HttpResponseMessage> SignInAsync(HttpClient client, string email, string code = Code, string turnstile = "ok") =>
        client.PostAsJsonAsync("/access/sign-in", new { email, code, turnstileToken = turnstile });

    private static async Task<SignedIn> SignedInAsync(HttpResponseMessage response)
    {
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return (await response.Content.ReadFromJsonAsync<SignedIn>())!;
    }

    private static async Task<string> ErrorAsync(HttpResponseMessage response)
    {
        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        return (await response.Content.ReadFromJsonAsync<SetupProblem>())!.Error;
    }

    private static Task<HttpResponseMessage> SendAsync(HttpClient client, HttpMethod method, string path, string? session)
    {
        var request = new HttpRequestMessage(method, path);
        if (session is not null)
        {
            request.Headers.Add("X-Access-Session", session);
        }
        return client.SendAsync(request);
    }

    private static async Task<HttpStatusCode> ReadAsync(HttpClient client, string slug, string session) =>
        (await SendAsync(client, HttpMethod.Get, $"/areas/training/posts/{slug}", session)).StatusCode;

    private static ApiFactory NewApi() => new ApiFactory().WithSetting("Access:ExchangesPerMinute", "1000");

    private sealed record OwnedCorpus(string Owner, string Alex, string AlexSlug, string Session);

    /// <summary>An owner who has signed in, and a Client with one plan.</summary>
    private static async Task<OwnedCorpus> OwnedCorpusAsync(ApiFactory api, HttpClient client)
    {
        using var ingest = api.CreateIngestClient();
        var (owner, alex, slug) = (TestPosts.NewUlid(), TestPosts.NewUlid(), TestPosts.NewSlug("alex"));
        await Ingest.RunWithClientsAsync(
            ingest,
            Clients((owner, "Casey Owner")) + "\n  owner: true\n" + Clients((alex, "Alex Example")),
            TestPosts.Markdown(TestPosts.NewUlid(), slug, title: "Alex plan", area: "training", audience: alex));
        var signedIn = await SignedInAsync(await SetUpAsync(client, await InviteAsync(api, owner), NewEmail(), OwnerCode));
        return new OwnedCorpus(owner, alex, slug, signedIn.Session);
    }

    [Test]
    public async Task An_invite_sets_up_a_login_that_reads_the_clients_posts_and_signs_in_elsewhere()
    {
        await using var api = NewApi();
        using var client = api.CreateClient();
        var corpus = await IngestCorpusAsync(api);
        var email = NewEmail();

        var setup = await SignedInAsync(await SetUpAsync(client, await InviteAsync(api, corpus.Alex), $" {email.ToUpperInvariant()} "));
        var elsewhere = await SignedInAsync(await SignInAsync(client, email));

        setup.ClientName.ShouldBe("Alex Example");
        setup.MaxAgeSeconds.ShouldBe(365 * 24 * 60 * 60);
        foreach (var session in new[] { setup.Session, elsewhere.Session })
        {
            (await ReadAsync(client, corpus.AlexOnly, session)).ShouldBe(HttpStatusCode.OK);
            (await ReadAsync(client, corpus.Shared, session)).ShouldBe(HttpStatusCode.OK);
            (await ReadAsync(client, corpus.SamOnly, session)).ShouldBe(HttpStatusCode.NotFound);
        }
    }

    [Test]
    public async Task An_invite_works_once_and_a_newer_one_replaces_it()
    {
        await using var api = NewApi();
        using var client = api.CreateClient();
        var corpus = await IngestCorpusAsync(api);
        var replaced = await InviteAsync(api, corpus.Alex);
        var token = await InviteAsync(api, corpus.Alex);

        (await ErrorAsync(await SetUpAsync(client, replaced, NewEmail()))).ShouldBe("link");
        await SignedInAsync(await SetUpAsync(client, token, NewEmail()));
        (await ErrorAsync(await SetUpAsync(client, token, NewEmail()))).ShouldBe("link");
        (await ErrorAsync(await SetUpAsync(client, "made-up", NewEmail()))).ShouldBe("link");
    }

    [Test]
    public async Task Two_submissions_of_one_invite_set_up_one_login()
    {
        await using var api = NewApi();
        using var client = api.CreateClient();
        var corpus = await IngestCorpusAsync(api);
        var token = await InviteAsync(api, corpus.Alex);

        var responses = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => SetUpAsync(client, token, NewEmail())));

        responses.Count(r => r.StatusCode == HttpStatusCode.OK).ShouldBe(1);
    }

    [Test]
    public async Task An_invite_expires_after_seven_days()
    {
        var clock = new MovableClock();
        await using var api = NewApi().WithServices(services => services.AddSingleton<TimeProvider>(clock));
        using var client = api.CreateClient();
        var corpus = await IngestCorpusAsync(api);
        var token = await InviteAsync(api, corpus.Alex);

        clock.Advance(TimeSpan.FromDays(7) + TimeSpan.FromMinutes(1));

        (await ErrorAsync(await SetUpAsync(client, token, NewEmail()))).ShouldBe("link");
    }

    [Test]
    public async Task A_bad_email_or_code_says_so_and_leaves_the_invite_usable()
    {
        await using var api = NewApi();
        using var client = api.CreateClient();
        var corpus = await IngestCorpusAsync(api);
        var taken = NewEmail();
        await SignedInAsync(await SetUpAsync(client, await InviteAsync(api, corpus.Sam), taken));
        var token = await InviteAsync(api, corpus.Alex);

        (await ErrorAsync(await SetUpAsync(client, token, "not-an-address"))).ShouldBe("email");
        (await ErrorAsync(await SetUpAsync(client, token, NewEmail(), "1234567"))).ShouldBe("codeTooShort");
        (await ErrorAsync(await SetUpAsync(client, token, NewEmail(), new string('x', 129)))).ShouldBe("codeTooLong");
        (await ErrorAsync(await SetUpAsync(client, token, taken))).ShouldBe("emailTaken");
        (await SetUpAsync(client, token, NewEmail(), turnstile: FakeTurnstile.BadToken)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        await SignedInAsync(await SetUpAsync(client, token, NewEmail()));
    }

    [Test]
    public async Task An_older_access_code_works_until_setup_finishes()
    {
        await using var api = NewApi();
        using var client = api.CreateClient();
        var corpus = await IngestCorpusAsync(api);
        var old = await IssueAsync(api, corpus.Alex);
        var token = await InviteAsync(api, corpus.Alex);

        (await ExchangeAsync(client, old)).StatusCode.ShouldBe(HttpStatusCode.OK);
        await SignedInAsync(await SetUpAsync(client, token, NewEmail()));
        (await ExchangeAsync(client, old)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Every_failed_sign_in_looks_the_same()
    {
        await using var api = NewApi();
        using var client = api.CreateClient();
        var corpus = await IngestCorpusAsync(api);
        var email = NewEmail();
        await SignedInAsync(await SetUpAsync(client, await InviteAsync(api, corpus.Alex), email));

        var responses = new[]
        {
            await SignInAsync(client, email, "wrong code"),
            await SignInAsync(client, NewEmail()),
            await SignInAsync(client, email, turnstile: FakeTurnstile.BadToken),
            await SignInAsync(client, email, new string('x', 129)),
        };

        responses.ShouldAllBe(r => r.StatusCode == HttpStatusCode.Unauthorized);
        (await Task.WhenAll(responses.Select(r => r.Content.ReadAsStringAsync()))).Distinct().Count().ShouldBe(1);
    }

    [Test]
    public async Task Five_wrong_codes_lock_the_login_for_fifteen_minutes_but_not_devices_already_signed_in()
    {
        var clock = new MovableClock();
        await using var api = NewApi().WithServices(services => services.AddSingleton<TimeProvider>(clock));
        using var client = api.CreateClient();
        var corpus = await IngestCorpusAsync(api);
        var email = NewEmail();
        var signedIn = await SignedInAsync(await SetUpAsync(client, await InviteAsync(api, corpus.Alex), email));

        // Four wrong, one right: the count starts over.
        for (var i = 0; i < 4; i++)
        {
            await SignInAsync(client, email, "wrong code");
        }
        await SignedInAsync(await SignInAsync(client, email));
        await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => SignInAsync(client, email, "wrong code")));

        (await SignInAsync(client, email)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await ReadAsync(client, corpus.AlexOnly, signedIn.Session)).ShouldBe(HttpStatusCode.OK);
        clock.Advance(TimeSpan.FromMinutes(16));
        await SignInAsync(client, email, "wrong code"); // one more miss after the lock doesn't lock it again
        await SignedInAsync(await SignInAsync(client, email));
    }

    [Test]
    public async Task A_reset_emails_a_link_that_changes_the_code_and_signs_other_devices_out()
    {
        await using var api = NewApi();
        using var client = api.CreateClient();
        var corpus = await IngestCorpusAsync(api);
        var email = NewEmail();
        var before = await SignedInAsync(await SetUpAsync(client, await InviteAsync(api, corpus.Alex), email));

        var known = await client.PostAsJsonAsync("/access/reset", new { email, turnstileToken = "ok" });
        await client.PostAsJsonAsync("/access/reset", new { email, turnstileToken = "ok" }); // too soon for a second email
        var unknown = await client.PostAsJsonAsync("/access/reset", new { email = NewEmail(), turnstileToken = "ok" });

        (known.StatusCode, unknown.StatusCode).ShouldBe((HttpStatusCode.Accepted, HttpStatusCode.Accepted));
        var sent = api.Email.Sent.ShouldHaveSingleItem();
        sent.To.ShouldBe(email);
        var link = sent.Text.Split('\n').Single(line => line.Contains("#invite=")).Trim();
        link.ShouldStartWith($"{ApiFactory.SiteUrl}/access/setup#invite=");
        (await ReadAsync(client, corpus.AlexOnly, before.Session)).ShouldBe(HttpStatusCode.OK); // asking changes nothing
        await SignedInAsync(await SetUpAsync(client, TokenOf(link), email, "a new code"));
        (await SignInAsync(client, email)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        await SignedInAsync(await SignInAsync(client, email, "a new code"));
        (await ReadAsync(client, corpus.AlexOnly, before.Session)).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task A_reset_whose_email_fails_looks_the_same_and_can_be_asked_for_again()
    {
        await using var api = NewApi();
        using var client = api.CreateClient();
        var corpus = await IngestCorpusAsync(api);
        var email = NewEmail();
        await SignedInAsync(await SetUpAsync(client, await InviteAsync(api, corpus.Alex), email));
        api.Email.Refuse = true;

        (await client.PostAsJsonAsync("/access/reset", new { email, turnstileToken = "ok" })).StatusCode.ShouldBe(HttpStatusCode.Accepted);
        api.Email.Refuse = false;
        await client.PostAsJsonAsync("/access/reset", new { email, turnstileToken = "ok" });

        api.Email.Sent.Count.ShouldBe(1);
        api.Logs.Lines.ShouldAllBe(line => !line.Contains(email, StringComparison.OrdinalIgnoreCase));
    }

    [Test]
    public async Task Neither_the_code_nor_the_link_is_stored_readably()
    {
        await using var api = NewApi();
        using var client = api.CreateClient();
        var corpus = await IngestCorpusAsync(api);
        const string code = "a very findable code";
        await SignedInAsync(await SetUpAsync(client, await InviteAsync(api, corpus.Alex), NewEmail(), code));
        var open = await InviteAsync(api, corpus.Sam);

        using var worker = Testing.WorkerClient();
        foreach (var table in new[] { "client_logins", "client_invites" })
        {
            var rows = await (await worker.PostAsJsonAsync("/d1/query", new { sql = $"SELECT * FROM {table}", @params = Array.Empty<string>() })).Content.ReadAsStringAsync();
            rows.ShouldNotContain(code);
            rows.ShouldNotContain(open);
        }
    }

    [Test]
    public async Task A_client_removed_from_the_clients_file_loses_their_login_and_invite_for_good()
    {
        await using var api = NewApi();
        using var client = api.CreateClient();
        var corpus = await IngestCorpusAsync(api);
        var email = NewEmail();
        await SignedInAsync(await SetUpAsync(client, await InviteAsync(api, corpus.Alex), email));
        var token = await InviteAsync(api, corpus.Alex);
        using var ingest = api.CreateIngestClient();
        await Ingest.RunWithClientsAsync(ingest, Clients((corpus.Sam, "Sam Sample")));

        await Ingest.RunWithClientsAsync(ingest, Clients((corpus.Alex, "Alex Example"), (corpus.Sam, "Sam Sample")));

        (await SignInAsync(client, email)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await ErrorAsync(await SetUpAsync(client, token, email))).ShouldBe("link");
    }

    [Test]
    public async Task The_owner_reads_every_private_post_needs_a_longer_code_and_signs_in_for_thirty_days()
    {
        var clock = new MovableClock();
        await using var api = NewApi().WithServices(services => services.AddSingleton<TimeProvider>(clock));
        using var client = api.CreateClient();
        var corpus = await OwnedCorpusAsync(api, client);

        (await ReadAsync(client, corpus.AlexSlug, corpus.Session)).ShouldBe(HttpStatusCode.OK);
        var token = await InviteAsync(api, corpus.Owner);
        (await ErrorAsync(await SetUpAsync(client, token, NewEmail(), "11character"))).ShouldBe("codeTooShort");
        (await SignedInAsync(await SetUpAsync(client, token, NewEmail(), OwnerCode))).MaxAgeSeconds.ShouldBe(30 * 24 * 60 * 60);
        var email = NewEmail();
        var latest = await SignedInAsync(await SetUpAsync(client, await InviteAsync(api, corpus.Owner), email, OwnerCode));
        clock.Advance(TimeSpan.FromDays(31));
        (await ReadAsync(client, corpus.AlexSlug, latest.Session)).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task The_owner_sees_clients_and_plans_invites_and_revokes()
    {
        await using var api = NewApi();
        using var client = api.CreateClient();
        var corpus = await OwnedCorpusAsync(api, client);

        async Task<ClientRow> AlexAsync() =>
            (await (await SendAsync(client, HttpMethod.Get, "/owner/clients", corpus.Session)).Content.ReadFromJsonAsync<ClientList>())!
                .Clients.Single(c => c.Id == corpus.Alex);

        var list = (await (await SendAsync(client, HttpMethod.Get, "/owner/clients", corpus.Session)).Content.ReadFromJsonAsync<ClientList>())!;
        list.Clients.Select(c => (c.Name, c.Owner, c.HasLogin)).ShouldBe([("Alex Example", false, false), ("Casey Owner", true, true)]);
        list.Posts.ShouldHaveSingleItem().ShouldBe(new PrivatePostRow(corpus.Alex, "Alex plan", corpus.AlexSlug));

        var invite = (await (await SendAsync(client, HttpMethod.Post, $"/owner/clients/{corpus.Alex}/invites", corpus.Session)).Content.ReadFromJsonAsync<InviteResponse>())!;
        (await AlexAsync()).InviteExpiresAt.ShouldBe(invite.ExpiresAt);
        var alex = await SignedInAsync(await SetUpAsync(client, TokenOf(invite.Link), NewEmail()));
        (await AlexAsync()).ShouldBe(new ClientRow(corpus.Alex, "Alex Example", false, true, false, null));

        (await SendAsync(client, HttpMethod.Delete, $"/owner/clients/{corpus.Alex}/access", corpus.Session)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await ReadAsync(client, corpus.AlexSlug, alex.Session)).ShouldBe(HttpStatusCode.NotFound);
        (await AlexAsync()).HasLogin.ShouldBeFalse();
    }

    [Test]
    public async Task Owner_endpoints_are_not_found_for_anyone_else()
    {
        await using var api = NewApi();
        using var client = api.CreateClient();
        var corpus = await OwnedCorpusAsync(api, client);
        var alex = (await SignedInAsync(await SetUpAsync(client, await InviteAsync(api, corpus.Alex), NewEmail()))).Session;
        // An Access Code issued to the owner is an ordinary Client's session.
        var byCode = (await (await ExchangeAsync(client, await IssueAsync(api, corpus.Owner))).Content.ReadFromJsonAsync<Exchanged>())!.Session;

        foreach (var session in new[] { null, "forged.value", alex, byCode, corpus.Session + "x" })
        {
            (await SendAsync(client, HttpMethod.Get, "/owner/clients", session)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
            (await SendAsync(client, HttpMethod.Post, $"/owner/clients/{corpus.Alex}/invites", session)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
            (await SendAsync(client, HttpMethod.Delete, $"/owner/clients/{corpus.Alex}/access", session)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        }
        (await ReadAsync(client, corpus.AlexSlug, byCode)).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Inviting_needs_the_admin_token_and_a_known_client()
    {
        await using var api = NewApi();
        using var client = api.CreateClient();
        using var admin = api.CreateAdminClient();
        var unknown = $"/admin/clients/{TestPosts.NewUlid()}/invites";

        (await client.PostAsync(unknown, null)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await admin.PostAsync(unknown, null)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}
