using System.ComponentModel.DataAnnotations;

namespace StoneLasley.Application.Ask;

/// <summary>
/// "Ask my site" (#30). The limits keep answers inside Workers AI's free 10,000 neurons a day; docs/deploy.md § Ask
/// has the arithmetic.
/// </summary>
public sealed class AskOptions
{
    public const string SectionName = "Ask";

    /// <summary>Use the in-process fake model (functional tests, E2E), so nothing calls Workers AI.</summary>
    public bool Fake { get; set; }

    /// <summary>How many Posts an answer may draw on. Each gives the model one chunk, numbered as a source.</summary>
    [Range(1, 10)]
    public int Sources { get; set; } = 5;

    [Range(1, 2000)]
    public int MaxQuestionLength { get; set; } = 300;

    /// <summary>The cap on each answer's length, and so on its cost.</summary>
    [Range(1, 1024)]
    public int MaxTokens { get; set; } = 300;

    /// <summary>Questions one visitor may ask a minute.</summary>
    [Range(1, 1000)]
    public int PermitsPerMinute { get; set; } = 10;

    /// <summary>Model calls a UTC day across the site: the backstop on spend, whoever is asking.</summary>
    [Range(0, 100_000)]
    public int DailyLimit { get; set; } = 500;
}
