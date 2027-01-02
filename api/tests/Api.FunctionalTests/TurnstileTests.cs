using System.Net;
using System.Text;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using StoneLasley.Application.Common.Interfaces;
using StoneLasley.Infrastructure;

namespace StoneLasley.Api.FunctionalTests;

/// <summary>The Turnstile adapter, with a stub standing in for Cloudflare's siteverify.</summary>
public class TurnstileTests
{
    private sealed class StubSiteverify(HttpStatusCode status, string body) : HttpMessageHandler
    {
        public string Sent { get; private set; } = "";

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Sent = await request.Content!.ReadAsStringAsync(cancellationToken);
            return new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
        }
    }

    private static async Task<(bool Passed, LogCapture Logs)> VerifyAsync(StubSiteverify siteverify)
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["Turnstile:SecretKey"] = "the-secret" })
            .Build();
        var logs = new LogCapture();
        var services = new ServiceCollection().AddLogging(logging => logging.AddProvider(logs)).AddSingleton<IConfiguration>(configuration);
        services.AddInfrastructure(configuration);
        services.AddHttpClient(nameof(ITurnstile)).ConfigurePrimaryHttpMessageHandler(() => siteverify);
        await using var provider = services.BuildServiceProvider();
        return (await provider.GetRequiredService<ITurnstile>().VerifyAsync("the-token", CancellationToken.None), logs);
    }

    [Test]
    public async Task A_solved_token_passes_on_the_secret_and_token_alone()
    {
        var siteverify = new StubSiteverify(HttpStatusCode.OK, """{"success":true,"error-codes":[],"hostname":"www.stonelasley.com"}""");

        (await VerifyAsync(siteverify)).Passed.ShouldBeTrue();

        siteverify.Sent.ShouldBe("secret=the-secret&response=the-token");
    }

    [Test]
    public async Task A_refusal_logs_why_but_never_the_secret_or_token()
    {
        var (passed, logs) = await VerifyAsync(new StubSiteverify(HttpStatusCode.OK, """{"success":false,"error-codes":["invalid-input-secret"]}"""));

        passed.ShouldBeFalse();
        logs.Lines.ShouldContain(line => line.Contains("invalid-input-secret"));
        logs.Lines.ShouldAllBe(line => !line.Contains("the-secret") && !line.Contains("the-token"));
    }

    [Test]
    public async Task An_error_page_is_a_refusal()
    {
        var (passed, logs) = await VerifyAsync(new StubSiteverify(HttpStatusCode.BadGateway, "<html>"));

        passed.ShouldBeFalse();
        logs.Lines.ShouldContain(line => line.Contains("502"));
    }
}
