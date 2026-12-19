using System.ComponentModel.DataAnnotations;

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
