using System.Text.RegularExpressions;
using StoneLasley.Application.Common.Interfaces;

namespace StoneLasley.Infrastructure.Fakes;

/// <summary>
/// Stands in for Workers AI where nothing may call it (functional tests, E2E): it names the first source it was given
/// and cites it, so an answer, its marker and its link are deterministic.
/// </summary>
internal sealed partial class FakeTextGenerator : ITextGenerator
{
    public Task<string> GenerateAsync(IReadOnlyList<ChatMessage> messages, int maxTokens, CancellationToken cancellationToken) =>
        Task.FromResult(FirstSource().Match(messages[^1].Content) is { Success: true } source
            ? $"{source.Groups["title"].Value} covers this [1]."
            : "I couldn't find that on this site.");

    // A source opens "[1] Title — Heading", or "[1] Title" for a Post without headings.
    [GeneratedRegex(@"^\[1\] (?<title>.+?)(?: — .*)?$", RegexOptions.Multiline)]
    private static partial Regex FirstSource();
}
