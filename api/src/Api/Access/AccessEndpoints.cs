using System.Text.Json;
using System.Threading.RateLimiting;
using Microsoft.Extensions.Options;
using StoneLasley.Application.Access;
using StoneLasley.Application.Common.Interfaces;
using StoneLasley.Application.Ingest;
using StoneLasley.Application.Instagram;
using StoneLasley.Application.Posts;
using StoneLasley.Application.Search;
using StoneLasley.Domain.Access;

namespace StoneLasley.Api.Access;

public static class AccessEndpoints
{
    public const string ExchangePolicy = "access-exchange";
    public const string SessionHeader = "X-Access-Session";

    public sealed record ExchangeRequest(string? Code, string? TurnstileToken);

    public sealed record SignInRequest(string? Email, string? Code, string? TurnstileToken);

    public sealed record SetupRequest(string? Token, string? Email, string? Code, string? TurnstileToken);

    public sealed record ResetRequest(string? Email, string? TurnstileToken);

    public sealed record IssueRequest(string? Email);

    public sealed record InstagramTokenRequest(string Token);

    // One message for every failure, so a wrong, revoked or unknown code looks the same.
    private static readonly object Refused = new { error = "That code didn't work." };

    /// <summary>
    /// The caller's IP as our own ingress saw it: the right-most X-Forwarded-For hop (Container Apps appends it,
    /// so a caller can't choose it), else the connection. Left-most entries are whatever the caller sent.
    /// </summary>
    public static string ClientIp(HttpContext context) =>
        context.Request.Headers["X-Forwarded-For"].ToString().Split(',')[^1].Trim() is { Length: > 0 } forwarded
            ? forwarded
            : context.Connection.RemoteIpAddress?.ToString() ?? "unknown";

    /// <summary>
    /// Exchanges per IP per minute: <c>Access:ExchangesPerMinute</c>, default 10. E2E raises it, since every exchange
    /// there comes from the one Next server.
    /// </summary>
    public static IServiceCollection AddAccessRateLimit(this IServiceCollection services, IConfiguration configuration)
    {
        var permits = configuration.GetValue("Access:ExchangesPerMinute", 10);
        return services.AddRateLimiter(limiter =>
        {
            limiter.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            limiter.AddPolicy(ExchangePolicy, context => RateLimitPartition.GetFixedWindowLimiter(
                ClientIp(context),
                _ => new FixedWindowRateLimiterOptions { PermitLimit = permits, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
        });
    }

    public static IEndpointRouteBuilder MapAccess(this IEndpointRouteBuilder app)
    {
        app.MapPost("/access/exchange", async (ExchangeRequest request, HttpContext context, ITurnstile turnstile, AccessService access, CancellationToken cancellationToken) =>
        {
            if (string.IsNullOrWhiteSpace(request.Code)
                || string.IsNullOrWhiteSpace(request.TurnstileToken)
                || !await turnstile.VerifyAsync(request.TurnstileToken, ClientIp(context), cancellationToken)
                || await access.ExchangeAsync(request.Code, cancellationToken) is not { } exchanged)
            {
                return Results.Json(Refused, statusCode: StatusCodes.Status401Unauthorized);
            }
            return Results.Ok(exchanged);
        }).RequireRateLimiting(ExchangePolicy);

        app.MapPost("/access/sign-in", async (SignInRequest request, HttpContext context, ITurnstile turnstile, LoginService logins, CancellationToken cancellationToken) =>
            !string.IsNullOrWhiteSpace(request.Email)
            && !string.IsNullOrEmpty(request.Code)
            && await IsPersonAsync(request.TurnstileToken, context, turnstile, cancellationToken)
            && await logins.SignInAsync(request.Email, request.Code, cancellationToken) is { } signedIn
                ? Results.Ok(signedIn)
                : Results.Json(Refused, statusCode: StatusCodes.Status401Unauthorized)).RequireRateLimiting(ExchangePolicy);

        // An invite or reset link: 400 with which part to fix, since only someone holding a live link gets past "link".
        app.MapPost("/access/setup", async (SetupRequest request, HttpContext context, ITurnstile turnstile, LoginService logins, CancellationToken cancellationToken) =>
        {
            if (!await IsPersonAsync(request.TurnstileToken, context, turnstile, cancellationToken))
            {
                return Results.Json(Refused, statusCode: StatusCodes.Status401Unauthorized);
            }
            var result = await logins.SetUpAsync(request.Token ?? "", request.Email ?? "", request.Code ?? "", cancellationToken);
            return result.SignedIn is { } signedIn
                ? Results.Ok(signedIn)
                : Results.Json(new { error = JsonNamingPolicy.CamelCase.ConvertName(result.Error.ToString()!), result.MinLength }, statusCode: StatusCodes.Status400BadRequest);
        }).RequireRateLimiting(ExchangePolicy);

        // Always 202, whether or not the address has a login.
        app.MapPost("/access/reset", async (ResetRequest request, HttpContext context, ITurnstile turnstile, LoginService logins, CancellationToken cancellationToken) =>
        {
            if (!string.IsNullOrWhiteSpace(request.Email) && await IsPersonAsync(request.TurnstileToken, context, turnstile, cancellationToken))
            {
                await logins.ResetAsync(request.Email, cancellationToken);
            }
            return Results.Accepted();
        }).RequireRateLimiting(ExchangePolicy);

        app.MapGet("/instagram/media", async (InstagramFeed feed, CancellationToken cancellationToken) =>
            Results.Ok(await feed.MediaAsync(cancellationToken)));

        app.MapGet("/access/me", async (HttpRequest request, AccessService access, CancellationToken cancellationToken) =>
            await access.ResolveAsync(request.Headers[SessionHeader].ToString(), cancellationToken) is { } session
                ? Results.Ok(new { session.ClientName, session.Owner })
                : Results.Unauthorized());

        // "Your content": everything the unlocked Client can read beyond the public site.
        app.MapGet("/access/posts", async (HttpRequest request, AccessService access, PostReader reader, CancellationToken cancellationToken) =>
            await access.ResolveAsync(request.Headers[SessionHeader].ToString(), cancellationToken) is { } session
                ? Results.Ok(new { session.ClientName, session.Owner, Posts = await reader.PrivateForClientAsync(session.ClientId, cancellationToken) })
                : Results.Unauthorized());

        // Stone, signed in on the site. Anyone else gets a 404, as if these didn't exist.
        var owner = app.MapGroup("/owner").AddEndpointFilter(async (invocation, next) =>
        {
            var http = invocation.HttpContext;
            var access = http.RequestServices.GetRequiredService<AccessService>();
            return await access.ResolveAsync(http.Request.Headers[SessionHeader].ToString(), http.RequestAborted) is { Owner: true }
                ? await next(invocation)
                : Results.NotFound();
        });

        owner.MapGet("/clients", async (LoginService logins, PostReader reader, CancellationToken cancellationToken) =>
            Results.Ok(new { Clients = await logins.ClientsAsync(cancellationToken), Posts = await reader.AllPrivateAsync(cancellationToken) }));

        owner.MapPost("/clients/{clientId}/invites", InviteAsync);

        owner.MapDelete("/clients/{clientId}/access", async (string clientId, AccessService access, CancellationToken cancellationToken) =>
        {
            await access.RevokeAsync(clientId, cancellationToken);
            return Results.NoContent();
        });

        var admin = app.MapGroup("/admin").AddEndpointFilter(RequireBearerToken.For<AdminOptions>(options => options.Token));

        // `sl invite`: how Stone's own login starts, since nobody is signed in yet to invite him.
        admin.MapPost("/clients/{clientId}/invites", InviteAsync);

        // The address is only for this send: it isn't stored, logged or returned. Re-issuing means giving it again.
        admin.MapPost("/clients/{clientId}/codes", async (string clientId, IssueRequest? request, AccessService access, CancellationToken cancellationToken) =>
        {
            if (request?.Email is not { } address || !EmailAddress.IsValid(address))
            {
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["email"] = ["'email' must be an email address."] });
            }
            try
            {
                return await access.IssueAsync(clientId, address, cancellationToken) is { } issued ? Results.Ok(issued) : Results.NotFound();
            }
            catch (EmailNotSentException exception)
            {
                // Nothing was stored, so the Client's current code still works.
                return Results.Json(new { error = exception.Message }, statusCode: StatusCodes.Status502BadGateway);
            }
        });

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

        admin.MapDelete("/clients/{clientId}/codes", async (string clientId, AccessService access, CancellationToken cancellationToken) =>
        {
            await access.RevokeAsync(clientId, cancellationToken);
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
