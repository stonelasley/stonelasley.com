using System.Text.Json;
using System.Threading.RateLimiting;
using Microsoft.Extensions.Options;
using StoneLasley.Application.Access;
using StoneLasley.Application.Common.Interfaces;
using StoneLasley.Application.Ingest;
using StoneLasley.Application.Instagram;
using StoneLasley.Application.Posts;
using StoneLasley.Application.Search;
using StoneLasley.Application.Workouts;

namespace StoneLasley.Api.Access;

public static class AccessEndpoints
{
    public const string AttemptPolicy = "access-attempt";
    public const string SessionHeader = "X-Access-Session";

    public sealed record SignInRequest(string? Email, string? Password, string? TurnstileToken);

    public sealed record SetupRequest(string? Token, string? Email, string? Password, string? TurnstileToken);

    public sealed record ResetRequest(string? Email, string? TurnstileToken);

    public sealed record InstagramTokenRequest(string Token);

    // One message for every failure, so an unknown email, a wrong password and a locked login look the same.
    private static readonly object Refused = new { error = "That email and password didn't work." };

    /// <summary>
    /// The caller's IP as our own ingress saw it: the right-most X-Forwarded-For hop (Container Apps appends it,
    /// so a caller can't choose it), else the connection. Left-most entries are whatever the caller sent.
    /// </summary>
    public static string ClientIp(HttpContext context) =>
        context.Request.Headers["X-Forwarded-For"].ToString().Split(',')[^1].Trim() is { Length: > 0 } forwarded
            ? forwarded
            : context.Connection.RemoteIpAddress?.ToString() ?? "unknown";

    /// <summary>
    /// Sign-in, setup and reset attempts per IP per minute: <c>Access:AttemptsPerMinute</c>, default 10. E2E raises it, since every attempt
    /// there comes from the one Next server.
    /// </summary>
    public static IServiceCollection AddAccessRateLimit(this IServiceCollection services, IConfiguration configuration)
    {
        var permits = configuration.GetValue("Access:AttemptsPerMinute", 10);
        return services.AddRateLimiter(limiter =>
        {
            limiter.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            limiter.AddPolicy(AttemptPolicy, context => RateLimitPartition.GetFixedWindowLimiter(
                ClientIp(context),
                _ => new FixedWindowRateLimiterOptions { PermitLimit = permits, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
        });
    }

    public static IEndpointRouteBuilder MapAccess(this IEndpointRouteBuilder app)
    {
        app.MapPost("/access/sign-in", async (SignInRequest request, HttpContext context, ITurnstile turnstile, LoginService logins, CancellationToken cancellationToken) =>
            !string.IsNullOrWhiteSpace(request.Email)
            && !string.IsNullOrEmpty(request.Password)
            && await IsPersonAsync(request.TurnstileToken, context, turnstile, cancellationToken)
            && await logins.SignInAsync(request.Email, request.Password, cancellationToken) is { } signedIn
                ? Results.Ok(signedIn)
                : Results.Json(Refused, statusCode: StatusCodes.Status401Unauthorized)).RequireRateLimiting(AttemptPolicy);

        // An invite or reset link: 400 with which part to fix, since only someone holding a live link gets past "link".
        app.MapPost("/access/setup", async (SetupRequest request, HttpContext context, ITurnstile turnstile, LoginService logins, CancellationToken cancellationToken) =>
        {
            if (!await IsPersonAsync(request.TurnstileToken, context, turnstile, cancellationToken))
            {
                return Results.Json(Refused, statusCode: StatusCodes.Status401Unauthorized);
            }
            var result = await logins.SetUpAsync(request.Token ?? "", request.Email ?? "", request.Password ?? "", cancellationToken);
            return result.SignedIn is { } signedIn
                ? Results.Ok(signedIn)
                : Results.Json(new { error = JsonNamingPolicy.CamelCase.ConvertName(result.Error.ToString()!), result.MinLength }, statusCode: StatusCodes.Status400BadRequest);
        }).RequireRateLimiting(AttemptPolicy);

        // Always 202, whether or not the address has a login.
        app.MapPost("/access/reset", async (ResetRequest request, HttpContext context, ITurnstile turnstile, LoginService logins, CancellationToken cancellationToken) =>
        {
            if (!string.IsNullOrWhiteSpace(request.Email) && await IsPersonAsync(request.TurnstileToken, context, turnstile, cancellationToken))
            {
                await logins.ResetAsync(request.Email, cancellationToken);
            }
            return Results.Accepted();
        }).RequireRateLimiting(AttemptPolicy);

        app.MapGet("/instagram/media", async (InstagramFeed feed, CancellationToken cancellationToken) =>
            Results.Ok(await feed.MediaAsync(cancellationToken)));

        app.MapGet("/workouts/split", async (WorkoutSplit split, CancellationToken cancellationToken) =>
            Results.Ok(await split.CurrentAsync(cancellationToken)));

        // "Your content": everything the signed-in Client can read beyond the public site.
        app.MapGet("/access/posts", async (HttpRequest request, LoginService logins, PostReader reader, CancellationToken cancellationToken) =>
            await logins.ResolveAsync(request.Headers[SessionHeader].ToString(), cancellationToken) is { } session
                ? Results.Ok(new { session.ClientName, session.Owner, Posts = await reader.PrivateForClientAsync(session.ClientId, cancellationToken) })
                : Results.Unauthorized());

        // Stone, signed in on the site. Anyone else gets a 404, as if these didn't exist.
        var owner = app.MapGroup("/owner").AddEndpointFilter(async (invocation, next) =>
        {
            var http = invocation.HttpContext;
            var logins = http.RequestServices.GetRequiredService<LoginService>();
            return await logins.ResolveAsync(http.Request.Headers[SessionHeader].ToString(), http.RequestAborted) is { Owner: true }
                ? await next(invocation)
                : Results.NotFound();
        });

        owner.MapGet("/clients", async (LoginService logins, PostReader reader, CancellationToken cancellationToken) =>
            Results.Ok(new { Clients = await logins.ClientsAsync(cancellationToken), Posts = await reader.AllPrivateAsync(cancellationToken) }));

        owner.MapPost("/clients/{clientId}/invites", InviteAsync);

        owner.MapDelete("/clients/{clientId}/access", async (string clientId, LoginService logins, CancellationToken cancellationToken) =>
        {
            await logins.RevokeAsync(clientId, cancellationToken);
            return Results.NoContent();
        });

        var admin = app.MapGroup("/admin").AddEndpointFilter(RequireBearerToken.For<AdminOptions>(options => options.Token));

        // `sl invite`: how Stone's own login starts, since nobody is signed in yet to invite him.
        admin.MapPost("/clients/{clientId}/invites", InviteAsync);

        admin.MapPut("/instagram/token", async (InstagramTokenRequest request, InstagramFeed feed, CancellationToken cancellationToken) =>
        {
            await feed.SetTokenAsync(request.Token, cancellationToken);
            return Results.NoContent();
        });

        // Called by the instagram-refresh GitHub Actions cron.
        admin.MapPost("/instagram/refresh", async (InstagramFeed feed, CancellationToken cancellationToken) =>
            await feed.RefreshAsync(cancellationToken)
                ? Results.NoContent()
                : Results.Conflict(new { error = "No Instagram token is stored; PUT one to /admin/instagram/token first." }));

        // Called by the hevy-sync GitHub Actions cron. Its log is public, so neither message names what's in the account.
        admin.MapPost("/hevy/sync", async (WorkoutSplit split, CancellationToken cancellationToken) =>
            await split.SyncAsync(cancellationToken) switch
            {
                HevyStatus.NoKey => Results.Conflict(new { error = "No Hevy API key is set (Hevy__ApiKey)." }),
                HevyStatus.NoFolder => Results.Conflict(new { error = "Hevy has no routine folder with the name in Hevy__Folder." }),
                _ => Results.NoContent(),
            });

        // Re-indexing (#44): build the new version's index alongside, then promote once the API runs on it.
        admin.MapPost("/vectors/rebuild", async (string version, VectorIndexer indexer, IOptions<SearchOptions> options, CancellationToken cancellationToken) =>
        {
            if (version == options.Value.Vector.IndexVersion)
            {
                return Results.Conflict(new { error = $"{version} is the active index version; rebuild into a new one." });
            }
            var (posts, vectors) = await indexer.RebuildAsync(version, cancellationToken);
            return Results.Ok(new { version, posts, vectors });
        });

        admin.MapPost("/vectors/promote", async (string version, VectorIndexer indexer, IOptions<SearchOptions> options, CancellationToken cancellationToken) =>
        {
            if (version != options.Value.Vector.IndexVersion)
            {
                return Results.Conflict(new { error = $"The API runs index version {options.Value.Vector.IndexVersion}; deploy it on {version} first." });
            }
            return await indexer.PromoteAsync(version, cancellationToken) ? Results.NoContent() : Results.NotFound();
        });

        admin.MapDelete("/clients/{clientId}/access", async (string clientId, LoginService logins, CancellationToken cancellationToken) =>
        {
            await logins.RevokeAsync(clientId, cancellationToken);
            return Results.NoContent();
        });

        return app;
    }

    private static async Task<IResult> InviteAsync(string clientId, LoginService logins, IOptions<AccessOptions> options, CancellationToken cancellationToken)
    {
        if (options.Value.SiteUrl is not { IsAbsoluteUri: true })
        {
            return Results.Json(new { error = "Access__SiteUrl isn't set, so there's no site to link to." }, statusCode: StatusCodes.Status502BadGateway);
        }
        return await logins.InviteAsync(clientId, cancellationToken) is { } invite ? Results.Ok(invite) : Results.NotFound();
    }

    private static async Task<bool> IsPersonAsync(string? token, HttpContext context, ITurnstile turnstile, CancellationToken cancellationToken) =>
        !string.IsNullOrWhiteSpace(token) && await turnstile.VerifyAsync(token, ClientIp(context), cancellationToken);
}
