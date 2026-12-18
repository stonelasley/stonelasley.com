using System.Text.Json.Serialization;
using StoneLasley.Api.Access;
using StoneLasley.Api.Ask;
using StoneLasley.Api.Ingest;
using StoneLasley.Api.Posts;
using StoneLasley.Application;
using StoneLasley.Application.Access;
using StoneLasley.Application.Ask;
using StoneLasley.Application.Posts;
using StoneLasley.Application.Search;
using StoneLasley.Infrastructure;

var builder = WebApplication.CreateBuilder(args);

builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
});

builder.Services.AddApplication();
builder.Services.AddInfrastructure(builder.Configuration);
builder.Services.AddOptions<SearchOptions>().BindConfiguration(SearchOptions.SectionName);
builder.Services.AddOptions<AdminOptions>()
    .BindConfiguration(AdminOptions.SectionName)
    .ValidateDataAnnotations()
    .ValidateOnStart();
builder.Services.AddOptions<AccessOptions>()
    .BindConfiguration(AccessOptions.SectionName)
    .ValidateDataAnnotations()
    .ValidateOnStart();
builder.Services.AddAccessRateLimit();
builder.Services.AddOptions<AskOptions>()
    .BindConfiguration(AskOptions.SectionName)
    .ValidateDataAnnotations()
    .ValidateOnStart();
builder.Services.AddAskRateLimit();
builder.Services.AddOptions<SiteOptions>().BindConfiguration(SiteOptions.SectionName);
builder.Services.AddOptions<IngestOptions>()
    .BindConfiguration(IngestOptions.SectionName)
    .ValidateDataAnnotations()
    .ValidateOnStart();

var app = builder.Build();

// Preview must never be indexed: everything it serves says so (Site:NoIndex).
if (app.Configuration.GetValue<bool>("Site:NoIndex"))
{
    app.Use((context, next) =>
    {
        context.Response.Headers["X-Robots-Tag"] = "noindex";
        return next(context);
    });
}

app.UseRateLimiter();

app.MapHealthChecks("/health");
app.MapAccess();
app.MapIngest();
app.MapPosts();
app.MapAsk();

app.Run();

public partial class Program;
