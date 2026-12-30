using System.Net.Http.Headers;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using StoneLasley.Application.Ask;
using StoneLasley.Application.Common.Interfaces;
using StoneLasley.Application.Search;
using StoneLasley.Infrastructure.AzureOpenAI;
using StoneLasley.Infrastructure.Email;
using StoneLasley.Infrastructure.Fakes;
using StoneLasley.Infrastructure.Hevy;
using StoneLasley.Infrastructure.Instagram;
using StoneLasley.Infrastructure.Site;
using StoneLasley.Infrastructure.Turnstile;
using StoneLasley.Infrastructure.Worker;

namespace StoneLasley.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddOptions<WorkerOptions>()
            .BindConfiguration(WorkerOptions.SectionName)
            .ValidateDataAnnotations()
            .ValidateOnStart();

        services.AddHttpClient<ID1Database, WorkerD1Database>((provider, http) =>
        {
            var options = provider.GetRequiredService<IOptions<WorkerOptions>>().Value;
            http.BaseAddress = options.BaseUrl;
            http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", options.Secret);
            http.Timeout = TimeSpan.FromSeconds(10);
        });

        services.AddOptions<ImageOptions>()
            .BindConfiguration(ImageOptions.SectionName)
            .ValidateDataAnnotations()
            .ValidateOnStart();

        services.AddHttpClient<IImageStore, WorkerImageStore>((provider, http) =>
        {
            var options = provider.GetRequiredService<IOptions<WorkerOptions>>().Value;
            http.BaseAddress = options.BaseUrl;
            http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", options.Secret);
            http.Timeout = TimeSpan.FromSeconds(60);
        });

        if (configuration.GetValue<bool>($"{SearchOptions.SectionName}:Vector:Fake"))
        {
            services.AddSingleton<IEmbedder, FakeEmbedder>();
            services.AddSingleton<IVectorIndex, InMemoryVectorIndex>();
        }
        else
        {
            services.AddHttpClient<IEmbedder, WorkerEmbedder>(WorkerClient);
            services.AddHttpClient<IVectorIndex, WorkerVectorIndex>(WorkerClient);
        }

        services.AddHttpClient<IAskLimit, WorkerAskLimit>(WorkerClient);
        if (configuration.GetValue<bool>($"{AskOptions.SectionName}:Fake"))
        {
            services.AddSingleton<IAnswerModel, FakeAnswerModel>();
        }
        else
        {
            services.AddOptions<AzureOpenAIOptions>()
                .BindConfiguration(AzureOpenAIOptions.SectionName)
                .ValidateDataAnnotations()
                .ValidateOnStart();
            services.AddHttpClient<IAnswerModel, AzureOpenAIAnswerModel>((provider, http) =>
            {
                http.BaseAddress = provider.GetRequiredService<IOptions<AzureOpenAIOptions>>().Value.Endpoint;
                http.Timeout = TimeSpan.FromSeconds(30);
            });
        }

        services.AddOptions<TurnstileOptions>().BindConfiguration(TurnstileOptions.SectionName);
        services.AddHttpClient<ITurnstile, CloudflareTurnstile>(http => http.Timeout = TimeSpan.FromSeconds(10));

        if (configuration.GetValue<bool>("Instagram:Fake"))
        {
            services.AddSingleton<IInstagram, FakeInstagram>();
        }
        else
        {
            services.AddHttpClient<IInstagram, InstagramGraph>(http =>
            {
                http.BaseAddress = new Uri("https://graph.instagram.com/");
                http.Timeout = TimeSpan.FromSeconds(30);
            });
        }

        services.AddOptions<HevyOptions>().BindConfiguration(HevyOptions.SectionName);
        if (configuration.GetValue<bool>($"{HevyOptions.SectionName}:Fake"))
        {
            services.AddSingleton<IHevy, FakeHevy>();
        }
        else
        {
            services.AddHttpClient<IHevy, HevyApi>(HevyOptions.HttpClientName, http =>
            {
                http.BaseAddress = new Uri("https://api.hevyapp.com/v1/");
                http.Timeout = TimeSpan.FromSeconds(30);
            });
        }

        services.AddOptions<ResendOptions>().BindConfiguration(ResendOptions.SectionName);
        if (configuration.GetValue<bool>($"{ResendOptions.SectionName}:Fake"))
        {
            services.AddSingleton<IEmailSender, FakeEmailSender>();
        }
        else
        {
            services.AddHttpClient<IEmailSender, ResendEmailSender>(ResendOptions.HttpClientName, http =>
            {
                http.BaseAddress = new Uri("https://api.resend.com/");
                // Resend answers 403 to a request without a User-Agent.
                http.DefaultRequestHeaders.UserAgent.ParseAdd("stonelasley-api");
                http.Timeout = TimeSpan.FromSeconds(15);
            });
        }

        services.AddHealthChecks().AddCheck<D1HealthCheck>("d1");

        services.AddOptions<RevalidationOptions>().BindConfiguration(RevalidationOptions.SectionName);
        services.AddHttpClient<ISiteRevalidator, WebhookSiteRevalidator>(http => http.Timeout = TimeSpan.FromSeconds(10));

        return services;
    }

    private static void WorkerClient(IServiceProvider provider, HttpClient http)
    {
        var options = provider.GetRequiredService<IOptions<WorkerOptions>>().Value;
        http.BaseAddress = options.BaseUrl;
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", options.Secret);
        http.Timeout = TimeSpan.FromSeconds(60);
    }
}
