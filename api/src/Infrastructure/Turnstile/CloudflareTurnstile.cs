using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using StoneLasley.Application.Common.Interfaces;

namespace StoneLasley.Infrastructure.Turnstile;

public sealed class TurnstileOptions
{
    public const string SectionName = "Turnstile";

    public string SecretKey { get; set; } = string.Empty;

    /// <summary>Accept any non-empty token (E2E, where the widget isn't rendered). Never in a deployed environment.</summary>
    public bool Fake { get; set; }
}

/// <summary>Verifies a Turnstile token with Cloudflare's siteverify, and logs why it refused one.</summary>
internal sealed partial class CloudflareTurnstile(HttpClient http, IOptions<TurnstileOptions> options, ILogger<CloudflareTurnstile> logger) : ITurnstile
{
    public async Task<bool> VerifyAsync(string token, CancellationToken cancellationToken)
    {
        if (options.Value.Fake)
        {
            return true;
        }
        // No remoteip: the API is called by the Next server, so the only address it knows isn't the visitor's.
        using var content = new FormUrlEncodedContent(new Dictionary<string, string> { ["secret"] = options.Value.SecretKey, ["response"] = token });
        using var response = await http.PostAsync("https://challenges.cloudflare.com/turnstile/v0/siteverify", content, cancellationToken);
        var result = await ReadAsync(response, cancellationToken);
        if (response.IsSuccessStatusCode && result?.Success == true)
        {
            return true;
        }
        LogRefused(logger, (int)response.StatusCode, string.Join(", ", result?.ErrorCodes ?? []), result?.Hostname);
        return false;
    }

    private static async Task<SiteverifyResponse?> ReadAsync(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        try
        {
            return await response.Content.ReadFromJsonAsync<SiteverifyResponse>(cancellationToken);
        }
        catch (JsonException)
        {
            return null; // An error page rather than an answer.
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Turnstile refused a token ({StatusCode}: {ErrorCodes}; hostname {Hostname}).")]
    private static partial void LogRefused(ILogger logger, int statusCode, string errorCodes, string? hostname);

    private sealed record SiteverifyResponse(
        bool Success, [property: JsonPropertyName("error-codes")] string[]? ErrorCodes, string? Hostname);
}
