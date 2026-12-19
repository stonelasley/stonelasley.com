using System.Net.Http.Headers;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using StoneLasley.Application.Common.Interfaces;
using StoneLasley.Infrastructure.Email;

namespace StoneLasley.Api.FunctionalTests;

/// <summary>
/// Hosts the API in-process, pointed at a Worker with the given secret.
/// </summary>
public sealed class ApiFactory(Uri workerUrl, string workerSecret) : WebApplicationFactory<Program>
{
    private readonly Dictionary<string, string?> _settings = [];

    public const string IngestToken = "functional-test-ingest-token";
    public const string ImagesBaseUrl = "https://img.test";
    public const string AdminToken = "functional-test-admin-token";

    public ApiFactory()
        : this(Testing.Worker.BaseUrl, WranglerDev.Secret)
    {
    }

    /// <summary>Stands in for Cloudflare Turnstile's siteverify (an external port).</summary>
    public FakeTurnstile Turnstile { get; } = new();

    /// <summary>Stands in for the Instagram API (an external port).</summary>
    public FakeInstagram Instagram { get; } = new();

    public const string SiteUrl = "https://site.test";

    /// <summary>Stands in for Resend (an external port), unless <see cref="WithResend"/> is used.</summary>
    public FakeEmailSender Email { get; } = new();

    /// <summary>Everything the API logged, at every level.</summary>
    public LogCapture Logs { get; } = new();

    private HttpMessageHandler? _resend;

    /// <summary>Send email through the real Resend adapter, with this handler standing in for api.resend.com.</summary>
    public ApiFactory WithResend(HttpMessageHandler resend)
    {
        _resend = resend;
        return this;
    }

    /// <summary>A client that carries the admin token.</summary>
    public HttpClient CreateAdminClient()
    {
        var client = CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", AdminToken);
        return client;
    }

    /// <summary>Stands in for the site's revalidate webhook (an external port).</summary>
    public FakeSiteRevalidator Revalidator { get; } = new();

    private bool _realVectors;
    private bool _realAnswers;
    private Action<IServiceCollection>? _services;

    /// <summary>Replace services at external ports, such as the embedder.</summary>
    public ApiFactory WithServices(Action<IServiceCollection> configure)
    {
        _services = configure;
        return this;
    }

    /// <summary>Use Workers AI and the ci Vectorize index instead of the fake (unless SL_FAKE_VECTORS=1).</summary>
    public ApiFactory WithRealVectors()
    {
        _realVectors = true;
        return this;
    }

    /// <summary>Answer "Ask" with the Azure OpenAI deployment that AzureOpenAI__* points at, instead of the fake.</summary>
    public ApiFactory WithRealAnswers()
    {
        _realAnswers = true;
        return this;
    }

    /// <summary>
    /// A second API host sharing this one's in-process vector index (so a test can switch versions the way a
    /// redeploy would), with one setting changed.
    /// </summary>
    public ApiFactory WithSettingOnNewHost(string key, string value)
    {
        var next = new ApiFactory();
        foreach (var (k, v) in _settings)
        {
            next._settings[k] = v;
        }
        next._settings[key] = value;
        var index = Services.GetRequiredService<IVectorIndex>();
        next._services = services => services.AddSingleton(index);
        return next;
    }

    public ApiFactory WithSetting(string key, string? value)
    {
        _settings[key] = value;
        return this;
    }

    /// <summary>A client that carries the ingest token.</summary>
    public HttpClient CreateIngestClient()
    {
        var client = CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", IngestToken);
        return client;
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("Worker:BaseUrl", workerUrl.ToString());
        builder.UseSetting("Worker:Secret", workerSecret);
        builder.UseSetting("Ingest:Token", IngestToken);
        builder.UseSetting("Images:BaseUrl", ImagesBaseUrl);
        builder.UseSetting("Admin:Token", AdminToken);
        builder.UseSetting("Access:SessionKey", "functional-test-session-key-0123456789abcdef");
        builder.UseSetting("Access:SiteUrl", SiteUrl);
        builder.UseSetting("Search:Vector:Namespace", Testing.VectorNamespace);
        // No Azure OpenAI key in tests: the Ask tests script the model at its port, and only the answer eval pays for it.
        builder.UseSetting("Ask:Fake", _realAnswers ? "false" : "true");
        // Only the vector tests pay for real embeddings; everything else uses the in-process fake.
        builder.UseSetting("Search:Vector:Fake", WranglerDev.FakeVectors || !_realVectors ? "true" : "false");
        foreach (var (key, value) in _settings)
        {
            builder.UseSetting(key, value);
        }
        // Provider-specific, so it outranks appsettings' levels: the capture sees Debug and Trace lines too.
        builder.ConfigureLogging(logging => logging.AddProvider(Logs).AddFilter<LogCapture>(null, LogLevel.Trace));
        builder.ConfigureTestServices(services =>
        {
            services.AddSingleton<ISiteRevalidator>(Revalidator);
            services.AddSingleton<ITurnstile>(Turnstile);
            services.AddSingleton<IInstagram>(Instagram);
            if (_resend is { } resend)
            {
                services.AddHttpClient(ResendOptions.HttpClientName).ConfigurePrimaryHttpMessageHandler(() => resend);
            }
            else
            {
                services.AddSingleton<IEmailSender>(Email);
            }
            _services?.Invoke(services);
        });
    }
}
