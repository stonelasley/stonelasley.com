using System.Globalization;
using System.Text.RegularExpressions;

namespace StoneLasley.Domain.Ask;

/// <summary>
/// An answer with its [n] markers renumbered, and which source each new number is: <c>Sources[0]</c> is the source
/// the answer's [1] cites, numbered as the model was given it.
/// </summary>
public sealed record CitedAnswer(string Text, IReadOnlyList<int> Sources);

public static partial class Citations
{
    /// <summary>
    /// Keeps only the markers that name sources 1 to <paramref name="sourceCount"/>, so an answer can't cite a Post the
    /// model wasn't given, and renumbers them in the order they're first cited. A grouped marker such as [2, 3] becomes
    /// one marker per source. A marker left naming nothing goes, along with the space before it. A source list at the
    /// end ("Source: [1]") goes first: only what the sentences cite counts.
    /// </summary>
    public static CitedAnswer Resolve(string answer, int sourceCount)
    {
        var cited = new List<int>();
        var text = Marker().Replace(SourceList().Replace(answer, ""), match =>
        {
            var kept = match.Groups["n"].Captures
                .Select(capture => int.Parse(capture.Value, CultureInfo.InvariantCulture))
                .Where(number => number >= 1 && number <= sourceCount)
                .Distinct()
                .ToList();
            if (kept.Count == 0)
            {
                return "";
            }
            cited.AddRange(kept.Where(number => !cited.Contains(number)));
            return match.Groups["space"].Value + string.Concat(kept.Select(number => $"[{cited.IndexOf(number) + 1}]"));
        });
        return new CitedAnswer(text.Trim(), cited);
    }

    // [0-9], not \d: \d matches every script's digits, which int.Parse rejects. Small models often write
    // [Source 2] for [2], so that reads the same.
    [GeneratedRegex(@"(?<space>\s*)\[(?:sources?\s*)?(?<n>[0-9]{1,3})(?:\s*,\s*(?:sources?\s*)?(?<n>[0-9]{1,3}))*\]", RegexOptions.IgnoreCase)]
    private static partial Regex Marker();

    // Granite ends most answers with one, despite being told not to: "Source: [1]", "Source: 1.",
    // "Source: [1]. Source: [2].", "Sources: [1], [2]".
    [GeneratedRegex(@"(?:\s*\bsources?\s*:\s*\[?[0-9]{1,3}\]?(?:\s*(?:,|and)\s*\[?[0-9]{1,3}\]?)*\.?)+\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex SourceList();
}
