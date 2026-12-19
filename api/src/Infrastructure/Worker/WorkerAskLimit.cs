using System.Net.Http.Json;
using StoneLasley.Application.Common.Interfaces;

namespace StoneLasley.Infrastructure.Worker;

/// <summary>The Worker's rate limiting bindings through its <c>/ratelimit/ask</c>.</summary>
internal sealed class WorkerAskLimit(HttpClient http) : IAskLimit
{
    public async Task<bool> AllowAsync(string visitor, CancellationToken cancellationToken)
    {
        using var response = await http.PostAsJsonAsync("ratelimit/ask", new { key = visitor }, cancellationToken);
        response.EnsureSuccessStatusCode();
        var body = await response.Content.ReadFromJsonAsync<LimitResponse>(cancellationToken)
            ?? throw new InvalidOperationException("The Worker returned no rate limit decision.");
        return body.Allowed;
    }

    private sealed record LimitResponse(bool Allowed);
}
