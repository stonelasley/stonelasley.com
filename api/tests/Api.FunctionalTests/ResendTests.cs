using System.Net;
using System.Text;
using System.Text.Json;
using static StoneLasley.Api.FunctionalTests.AccessTests;

namespace StoneLasley.Api.FunctionalTests;

/// <summary>The Resend adapter, with a stub standing in for api.resend.com.</summary>
public class ResendTests
{
    private const string ApiKey = "re_functional_test_key";
    private const string From = "Stone Lasley <access@example.com>";

    private sealed record Received(HttpMethod Method, Uri? Uri, string? Authorization, string UserAgent, string Body);

    /// <summary>Answers every request with the given status and body, and records what it was sent.</summary>
    private sealed class StubResend(HttpStatusCode status, string body) : HttpMessageHandler
    {
        public List<Received> Requests { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Requests.Add(new Received(
                request.Method,
                request.RequestUri,
                request.Headers.Authorization?.ToString(),
                request.Headers.UserAgent.ToString(),
                await request.Content!.ReadAsStringAsync(cancellationToken)));
            return new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
        }
    }

    private static ApiFactory Api(StubResend resend, string? apiKey = ApiKey) =>
        new ApiFactory().WithResend(resend).WithSetting("Resend:ApiKey", apiKey).WithSetting("Resend:From", From);

    [Test]
    public async Task Sends_one_email_with_both_parts_the_key_and_a_user_agent()
    {
        var resend = new StubResend(HttpStatusCode.OK, """{"id":"49a3999c-0ce1-4ea6-ab68-afcd6dc2e794"}""");
        await using var api = Api(resend);
        var corpus = await IngestCorpusAsync(api);

        var code = await IssueAsync(api, corpus.Alex, "alex@example.com");

        var sent = resend.Requests.ShouldHaveSingleItem();
        sent.Method.ShouldBe(HttpMethod.Post);
        sent.Uri.ShouldBe(new Uri("https://api.resend.com/emails"));
        sent.Authorization.ShouldBe($"Bearer {ApiKey}");
        sent.UserAgent.ShouldNotBeNullOrEmpty();
        var body = JsonDocument.Parse(sent.Body).RootElement;
        body.GetProperty("from").GetString().ShouldBe(From);
        body.GetProperty("to").EnumerateArray().Select(to => to.GetString()).ShouldBe(["alex@example.com"]);
        body.GetProperty("subject").GetString().ShouldNotBeNullOrEmpty();
        body.GetProperty("text").GetString()!.ShouldContain($"{ApiFactory.SiteUrl}/access#code={code}");
        body.GetProperty("html").GetString()!.ShouldContain($"{ApiFactory.SiteUrl}/access#code={code}");
    }

    [Test]
    public async Task A_refusal_names_its_status_and_error_but_never_the_address()
    {
        const string address = "refused-client@example.com";
        // Resend's messages can quote the request, so this one does.
        var resend = new StubResend(
            HttpStatusCode.UnprocessableEntity,
            $$"""{"statusCode":422,"name":"validation_error","message":"Invalid `to` field: {{address}}"}""");
        await using var api = Api(resend);
        var corpus = await IngestCorpusAsync(api);

        var response = await PostIssueAsync(api, corpus.Alex, address);

        response.StatusCode.ShouldBe(HttpStatusCode.BadGateway);
        var error = await response.Content.ReadAsStringAsync();
        error.ShouldContain("Resend refused the email (422 validation_error).");
        error.ShouldNotContain(address);
        api.Logs.Lines.ShouldNotBeEmpty();
        api.Logs.Lines.ShouldAllBe(line => !line.Contains(address, StringComparison.OrdinalIgnoreCase));
    }

    [Test]
    public async Task Without_a_key_issuing_fails_without_calling_resend_and_the_earlier_code_still_works()
    {
        var resend = new StubResend(HttpStatusCode.OK, """{"id":"x"}""");
        await using var api = Api(resend);
        using var client = api.CreateClient();
        var corpus = await IngestCorpusAsync(api);
        var code = await IssueAsync(api, corpus.Alex);
        await using var keyless = api.WithSettingOnNewHost("Resend:ApiKey", "").WithResend(resend);

        var response = await PostIssueAsync(keyless, corpus.Alex, "alex@example.com");

        response.StatusCode.ShouldBe(HttpStatusCode.BadGateway);
        (await response.Content.ReadAsStringAsync()).ShouldContain("Resend__ApiKey");
        resend.Requests.Count.ShouldBe(1);
        (await ExchangeAsync(client, code)).StatusCode.ShouldBe(HttpStatusCode.OK);
    }
}
