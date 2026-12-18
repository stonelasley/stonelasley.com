using System.Net.Http.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Logging;
using StoneLasley.Application.Common.Interfaces;

namespace StoneLasley.Infrastructure.Worker;

/// <summary>Workers AI text generation through the Worker's <c>/ai/generate</c>, which fixes the model.</summary>
internal sealed partial class WorkerTextGenerator(HttpClient http, ILogger<WorkerTextGenerator> logger) : ITextGenerator
{
    public async Task<string> GenerateAsync(IReadOnlyList<ChatMessage> messages, int maxTokens, CancellationToken cancellationToken)
    {
        using var response = await http.PostAsJsonAsync("ai/generate", new { messages, maxTokens }, cancellationToken);
        response.EnsureSuccessStatusCode();
        var body = await response.Content.ReadFromJsonAsync<GenerateResponse>(cancellationToken)
            ?? throw new InvalidOperationException("The Worker returned no reply.");
        // Token counts are what Workers AI bills in neurons, so each answer's cost shows in the logs.
        if (body.Usage is { } usage)
        {
            LogUsage(logger, usage.PromptTokens, usage.CompletionTokens);
        }
        return body.Response;
    }

    private sealed record GenerateResponse(string Response, Usage? Usage);

    private sealed record Usage(
        [property: JsonPropertyName("prompt_tokens")] int PromptTokens,
        [property: JsonPropertyName("completion_tokens")] int CompletionTokens);

    [LoggerMessage(Level = LogLevel.Information, Message = "Generated an answer from {PromptTokens} prompt tokens and {CompletionTokens} completion tokens")]
    private static partial void LogUsage(ILogger logger, int promptTokens, int completionTokens);
}
