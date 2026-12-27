using System.Text.RegularExpressions;

namespace StoneLasley.Domain.Ask;

/// <summary>An answer with only the [n] markers that name a real source, and the sources it cites, in order.</summary>
public sealed record CitedAnswer(string Text, IReadOnlyList<int> Cited);

public static partial class Citations
{
    /// <summary>
    /// Keeps the numbers in [n] (or grouped [n, m]) markers that name sources 1 to <paramref name="sourceCount"/>
    /// and drops the others, so the model can't cite a Post it wasn't given. A marker left with no number goes,
    /// along with the space before it.
    /// </summary>
    public static CitedAnswer Resolve(string answer, int sourceCount)
    {
        var cited = new List<int>();
        var text = Marker().Replace(answer, match =>
        {
            var kept = match.Groups["n"].Captures
                .Select(capture => int.Parse(capture.Value))
                .Where(number => number >= 1 && number <= sourceCount)
                .Distinct()
                .ToList();
            if (kept.Count == 0)
            {
                return "";
            }
            cited.AddRange(kept.Where(number => !cited.Contains(number)));
            return $"{match.Groups["space"].Value}[{string.Join(", ", kept)}]";
        });
        return new CitedAnswer(text.Trim(), cited);
    }

    // [0-9], not \d: \d matches every script's digits, which int.Parse rejects.
    [GeneratedRegex(@"(?<space>\s*)\[(?<n>[0-9]{1,3})(?:\s*,\s*(?<n>[0-9]{1,3}))*\]")]
    private static partial Regex Marker();
}
