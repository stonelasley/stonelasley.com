using System.Net;
using System.Net.Http.Json;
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

    /// <summary>Asks for a reset for a Client who has just set up a login with this email.</summary>
    private static async Task ResetAsync(ApiFactory api, string email)
    {
        using var client = api.CreateClient();
        var corpus = await IngestCorpusAsync(api);
        await SignedInAsync(await SetUpAsync(client, await InviteAsync(api, corpus.Alex), email));
        (await client.PostAsJsonAsync("/access/reset", new { email, turnstileToken = "ok" })).StatusCode.ShouldBe(HttpStatusCode.Accepted);
    }

    [Test]
    public async Task Sends_one_email_with_both_parts_the_key_and_a_user_agent()
    {
        var resend = new StubResend(HttpStatusCode.OK, """{"id":"49a3999c-0ce1-4ea6-ab68-afcd6dc2e794"}""");
        await using var api = Api(resend);
        var email = NewEmail();

        await ResetAsync(api, email);

        var sent = resend.Requests.ShouldHaveSingleItem();
        sent.Method.ShouldBe(HttpMethod.Post);
        sent.Uri.ShouldBe(new Uri("https://api.resend.com/emails"));
        sent.Authorization.ShouldBe($"Bearer {ApiKey}");
        sent.UserAgent.ShouldNotBeNullOrEmpty();
        var body = JsonDocument.Parse(sent.Body).RootElement;
        body.GetProperty("from").GetString().ShouldBe(From);
        body.GetProperty("to").EnumerateArray().Select(to => to.GetString()).ShouldBe([email]);
        body.GetProperty("subject").GetString().ShouldNotBeNullOrEmpty();
        body.GetProperty("text").GetString()!.ShouldContain($"{ApiFactory.SiteUrl}/access/setup#invite=");
        body.GetProperty("html").GetString()!.ShouldContain($"{ApiFactory.SiteUrl}/access/setup#invite=");
    }

    [Test]
    public async Task A_refusal_logs_its_status_and_error_but_never_the_address()
    {
        var email = NewEmail();
        // Resend's messages can quote the request, so this one does.
        var resend = new StubResend(
            HttpStatusCode.UnprocessableEntity,
            $$"""{"statusCode":422,"name":"validation_error","message":"Invalid `to` field: {{email}}"}""");
        await using var api = Api(resend);

        await ResetAsync(api, email);

        api.Logs.Lines.ShouldContain(line => line.Contains("Resend refused the email (422 validation_error)."));
        api.Logs.Lines.ShouldAllBe(line => !line.Contains(email, StringComparison.OrdinalIgnoreCase));
    }

    [Test]
    public async Task Without_a_key_nothing_is_sent_and_the_log_says_why()
    {
        var resend = new StubResend(HttpStatusCode.OK, """{"id":"x"}""");
        await using var api = Api(resend, apiKey: "");

        await ResetAsync(api, NewEmail());

        resend.Requests.ShouldBeEmpty();
        api.Logs.Lines.ShouldContain(line => line.Contains("Resend__ApiKey"));
    }
}
