using System.Threading.RateLimiting;
using Microsoft.Extensions.Options;
using StoneLasley.Api.Access;
using StoneLasley.Application.Ask;

namespace StoneLasley.Api.Ask;

public static class AskEndpoints
{
    public const string Policy = "ask";
    public const string VisitorHeader = "X-Visitor-Ip";

    public sealed record AskRequest(string? Question);

    /// <summary>
    /// Who a question counts against. Every reader's question reaches the API from the site's server, so the site
    /// names the reader in X-Visitor-Ip; without it, the caller's own IP. A direct caller can set the header too, so
    /// it only keeps readers from sharing one limit: Ask:DailyLimit is what bounds spend.
    /// </summary>
    public static string Visitor(HttpContext context) =>
        context.Request.Headers[VisitorHeader].ToString().Trim() is { Length: > 0 } visitor
            ? visitor
            : AccessEndpoints.ClientIp(context);

    public static IServiceCollection AddAskRateLimit(this IServiceCollection services) =>
        services.AddRateLimiter(limiter => limiter.AddPolicy(Policy, context => RateLimitPartition.GetFixedWindowLimiter(
            Visitor(context),
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = context.RequestServices.GetRequiredService<IOptions<AskOptions>>().Value.PermitsPerMinute,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
            })));

    public static IEndpointRouteBuilder MapAsk(this IEndpointRouteBuilder app)
    {
        app.MapPost("/ask", async (AskRequest request, Asker asker, IOptions<AskOptions> options, CancellationToken cancellationToken) =>
        {
            var question = request.Question?.Trim() ?? "";
            var max = options.Value.MaxQuestionLength;
            if (question.Length == 0 || question.Length > max)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["question"] = [$"'question' must be 1 to {max} characters."] });
            }
            return await asker.AskAsync(question, cancellationToken) is { } answer
                ? Results.Ok(answer)
                : Results.Json(new { error = "Ask has answered all it can for today. Search still works." }, statusCode: StatusCodes.Status503ServiceUnavailable);
        }).RequireRateLimiting(Policy);

        return app;
    }
}
