using System.ComponentModel.DataAnnotations;
using System.Net.Http.Json;
using Microsoft.Extensions.Options;
using StoneLasley.Application.Common.Interfaces;

namespace StoneLasley.Infrastructure.AzureOpenAI;

/// <summary>The Azure OpenAI deployment "Ask" answers with (ADR 0005).</summary>
public sealed class AzureOpenAIOptions
{
    public const string SectionName = "AzureOpenAI";

    [Required]
    public Uri? Endpoint { get; set; }

    [Required]
    public string Deployment { get; set; } = "gpt-4o-mini";

    [Required]
    public string ApiKey { get; set; } = string.Empty;

    public string ApiVersion { get; set; } = "2024-10-21";

    /// <summary>Caps an answer's length, and so its cost.</summary>
    public int MaxTokens { get; set; } = 300;
}

/// <summary>Chat completions over REST, so no SDK is needed for one call.</summary>
internal sealed class AzureOpenAIAnswerModel(HttpClient http, IOptions<AzureOpenAIOptions> options) : IAnswerModel
{
    public async Task<string> AnswerAsync(string instructions, string prompt, CancellationToken cancellationToken)
    {
        var settings = options.Value;
        using var request = new HttpRequestMessage(
            HttpMethod.Post,
            $"openai/deployments/{Uri.EscapeDataString(settings.Deployment)}/chat/completions?api-version={Uri.EscapeDataString(settings.ApiVersion)}")
        {
            Content = JsonContent.Create(new
            {
                messages = new[]
                {
                    new { role = "system", content = instructions },
                    new { role = "user", content = prompt },
                },
                max_tokens = settings.MaxTokens,
                temperature = 0.2,
            }),
        };
        request.Headers.Add("api-key", settings.ApiKey);
        using var response = await http.SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();
        var body = await response.Content.ReadFromJsonAsync<CompletionResponse>(cancellationToken);
        return body?.Choices.FirstOrDefault()?.Message.Content
            ?? throw new InvalidOperationException("Azure OpenAI returned no answer.");
    }

    private sealed record CompletionResponse(IReadOnlyList<Choice> Choices);

    private sealed record Choice(Message Message);

    private sealed record Message(string? Content);
}
