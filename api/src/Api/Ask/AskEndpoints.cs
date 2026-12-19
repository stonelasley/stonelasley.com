using Microsoft.Extensions.Options;
using StoneLasley.Api.Access;
using StoneLasley.Application.Ask;
using StoneLasley.Application.Common.Interfaces;
using StoneLasley.Domain.Posts;

namespace StoneLasley.Api.Ask;

public static class AskEndpoints
{
    /// <summary>
    /// The visitor's IP as the site saw it. The site calls the API from its server, so without this every
    /// visitor would share the server's IP. Anyone can set it, which is why the Worker also limits the whole site.
    /// </summary>
    public const string VisitorHeader = "X-Visitor-Ip";

    public sealed record AskRequest(string? Question, string? Area);

    public static IEndpointRouteBuilder MapAsk(this IEndpointRouteBuilder app)
    {
        app.MapPost("/ask", async (AskRequest request, HttpContext context, Asker asker, IAskLimit limit, IOptions<AskOptions> options, CancellationToken cancellationToken) =>
        {
            var question = request.Question?.Trim() ?? "";
            var max = options.Value.MaxQuestionLength;
            if (question.Length == 0 || question.Length > max)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["question"] = [$"'question' must be 1 to {max} characters."] });
            }
            ContentArea? contentArea = null;
            if (!string.IsNullOrEmpty(request.Area))
            {
                if (!ContentAreas.TryParse(request.Area, out var parsed))
                {
                    return Results.NotFound();
                }
                contentArea = parsed;
            }

            // Only a question we'd answer spends the limit.
            var visitor = context.Request.Headers[VisitorHeader].ToString() is { Length: > 0 } forwarded
                ? forwarded
                : AccessEndpoints.ClientIp(context);
            if (!await limit.AllowAsync(visitor, cancellationToken))
            {
                return Results.StatusCode(StatusCodes.Status429TooManyRequests);
            }
            try
            {
                return Results.Ok(await asker.AskAsync(question, contentArea, cancellationToken));
            }
            catch (AnswerModelBusyException)
            {
                // The model's own rate limit: to the reader that's the same as ours, so try again shortly.
                return Results.StatusCode(StatusCodes.Status429TooManyRequests);
            }
        });

        return app;
    }
}
