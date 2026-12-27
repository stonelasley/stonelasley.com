using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using static StoneLasley.Api.FunctionalTests.AccessTests;

namespace StoneLasley.Api.FunctionalTests;

/// <summary>Issuing an Access Code emails the Client a one-click link, and only a sent email changes anything.</summary>
public class AccessEmailTests
{
    // Unique per test, so a scan of the shared D1 or the logs can't match another test's address.
    private static string NewAddress() => $"client-{Guid.NewGuid():N}@example.com";

    private static async Task<HttpResponseMessage> PostRawIssueAsync(ApiFactory api, string clientId, string? json)
    {
        using var admin = api.CreateAdminClient();
        return await admin.PostAsync(
            $"/admin/clients/{clientId}/codes",
            json is null ? null : new StringContent(json, Encoding.UTF8, "application/json"));
    }

    private static async Task<List<JsonElement>> GrantsAsync(string clientId)
    {
        using var worker = Testing.WorkerClient();
        var response = await worker.PostAsJsonAsync("/d1/query", new { sql = "SELECT * FROM access_grants WHERE client_id = ?", @params = new[] { clientId } });
        return [.. (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("results").EnumerateArray()];
    }

    [TestCase(null)]
    [TestCase("{}")]
    [TestCase("""{"email":""}""")]
    [TestCase("""{"email":"not-an-address"}""")]
    [TestCase("""{"email":"Alex Example <alex@example.com>"}""")]
    public async Task Issuing_without_an_email_or_with_a_malformed_one_is_a_bad_request_and_changes_nothing(string? body)
    {
        await using var api = new ApiFactory();
        using var client = api.CreateClient();
        var corpus = await IngestCorpusAsync(api);
        var code = await IssueAsync(api, corpus.Alex);

        var response = await PostRawIssueAsync(api, corpus.Alex, body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadAsStringAsync()).ShouldContain("'email' must be an email address.");
        api.Email.Sent.Count.ShouldBe(1);
        (await GrantsAsync(corpus.Alex)).Count.ShouldBe(1);
        (await ExchangeAsync(client, code)).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task When_the_email_fails_the_earlier_code_still_works_and_no_new_grant_exists()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateClient();
        var corpus = await IngestCorpusAsync(api);
        var code = await IssueAsync(api, corpus.Alex);
        api.Email.Refuse = true;

        var response = await PostIssueAsync(api, corpus.Alex, NewAddress());

        response.StatusCode.ShouldBe(HttpStatusCode.BadGateway);
        (await response.Content.ReadAsStringAsync()).ShouldContain("The fake provider refused the email.");
        var grants = await GrantsAsync(corpus.Alex);
        grants.Count.ShouldBe(1);
        grants[0].GetProperty("revoked_at").ValueKind.ShouldBe(JsonValueKind.Null);
        (await ExchangeAsync(client, code)).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Issuing_emails_the_client_one_link_to_the_sites_access_page_whose_code_exchanges()
    {
        await using var api = new ApiFactory();
        using var client = api.CreateClient();
        var corpus = await IngestCorpusAsync(api);
        var address = NewAddress();

        var response = await PostIssueAsync(api, corpus.Alex, address);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var issued = (await response.Content.ReadFromJsonAsync<IssuedCode>())!;
        var link = $"{ApiFactory.SiteUrl}/access#code={issued.Code}";
        issued.Link.ShouldBe(link);
        var sent = api.Email.Sent.ShouldHaveSingleItem();
        sent.To.ShouldBe(address);
        sent.Text.ShouldContain(link);
        sent.Text.ShouldContain(issued.Code);
        sent.Html.ShouldContain($"href=\"{link}\"");
        sent.Html.ShouldContain(issued.Code);
        (await ExchangeAsync(client, issued.Code)).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task The_address_reaches_no_d1_table_no_log_line_and_no_response()
    {
        await using var api = new ApiFactory();
        var corpus = await IngestCorpusAsync(api);
        var address = NewAddress();

        var issued = await PostIssueAsync(api, corpus.Alex, address);
        var malformed = await PostIssueAsync(api, corpus.Alex, $"Alex Example <{address}>");
        api.Email.Refuse = true;
        var refused = await PostIssueAsync(api, corpus.Alex, address);

        (issued.StatusCode, malformed.StatusCode, refused.StatusCode).ShouldBe((HttpStatusCode.OK, HttpStatusCode.BadRequest, HttpStatusCode.BadGateway));
        foreach (var response in new[] { issued, malformed, refused })
        {
            (await response.Content.ReadAsStringAsync()).ShouldNotContain(address, Case.Insensitive);
        }
        api.Logs.Lines.ShouldNotBeEmpty();
        api.Logs.Lines.ShouldAllBe(line => !line.Contains(address, StringComparison.OrdinalIgnoreCase));
        foreach (var (table, rows) in await EveryTableAsync())
        {
            rows.ShouldNotContain(address, Case.Insensitive, $"D1 table {table}");
        }
    }

    [TestCase("")]
    [TestCase("not-absolute")]
    public async Task Without_a_site_url_issuing_fails_and_changes_nothing(string siteUrl)
    {
        await using var api = new ApiFactory().WithSetting("Access:SiteUrl", siteUrl);
        using var client = api.CreateClient();
        var corpus = await IngestCorpusAsync(api);

        var response = await PostIssueAsync(api, corpus.Alex, NewAddress());

        response.StatusCode.ShouldBe(HttpStatusCode.BadGateway);
        (await response.Content.ReadAsStringAsync()).ShouldContain("Access__SiteUrl");
        api.Email.Sent.ShouldBeEmpty();
        (await GrantsAsync(corpus.Alex)).ShouldBeEmpty();
    }

    // Every row of every table in the shared D1, as the Worker returns it.
    private static async Task<List<(string Table, string Rows)>> EveryTableAsync()
    {
        using var worker = Testing.WorkerClient();
        var tables = await worker.PostAsJsonAsync("/d1/query", new
        {
            sql = @"SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\_%' ESCAPE '\' AND name NOT LIKE '\_cf\_%' ESCAPE '\'",
        });
        var names = (await tables.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("results").EnumerateArray()
            .Select(row => row.GetProperty("name").GetString()!)
            .ToList();
        names.ShouldContain("access_grants");
        var all = new List<(string, string)>();
        foreach (var name in names)
        {
            var rows = await worker.PostAsJsonAsync("/d1/query", new { sql = $"SELECT * FROM \"{name}\"" });
            rows.EnsureSuccessStatusCode();
            all.Add((name, await rows.Content.ReadAsStringAsync()));
        }
        return all;
    }
}
