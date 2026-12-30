using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using StoneLasley.Application.Access;
using StoneLasley.Application.Ask;
using StoneLasley.Application.Common;
using StoneLasley.Application.Ingest;
using StoneLasley.Application.Instagram;
using StoneLasley.Application.Posts;
using StoneLasley.Application.Search;
using StoneLasley.Application.Workouts;

namespace StoneLasley.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.AddScoped<IngestService>();
        services.AddScoped<PostReader>();
        services.AddScoped<LoginService>();
        services.AddSingleton<SessionSigner>();
        services.AddScoped<MetaStore>();
        services.AddScoped<InstagramFeed>();
        services.AddScoped<WorkoutSplit>();
        services.AddScoped<KeywordSearch>();
        services.AddScoped<VectorSearch>();
        services.AddScoped<Searcher>();
        services.AddScoped<VectorIndexer>();
        services.AddScoped<Asker>();
        services.TryAddSingleton(TimeProvider.System);
        return services;
    }
}
