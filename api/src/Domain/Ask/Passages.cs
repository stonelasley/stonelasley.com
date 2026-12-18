using System.Text.RegularExpressions;

namespace StoneLasley.Domain.Ask;

public static partial class Passages
{
    /// <summary>
    /// The chunk that has the most of the query's words, for a Post only the keyword leg found (the vector leg names
    /// its own best chunk). A word counts when a chunk's word starts with it, or it starts with a chunk's word of four
    /// letters or more, which stands in for FTS5's stemming ("bananas" finds "banana"). Words under three letters are
    /// skipped, since they start too many others. Ties go to the earlier chunk, nearer the Post's opening. Null when
    /// there are no chunks.
    /// </summary>
    public static string? BestChunk(IReadOnlyList<string> chunks, string query)
    {
        var terms = Words(query).Where(term => term.Length >= 3).Distinct().ToList();
        string? best = null;
        var bestCount = -1;
        foreach (var chunk in chunks)
        {
            var words = Words(chunk).ToHashSet();
            var count = terms.Count(term => words.Any(word => word.StartsWith(term, StringComparison.Ordinal) || (word.Length >= 4 && term.StartsWith(word, StringComparison.Ordinal))));
            if (count > bestCount)
            {
                (best, bestCount) = (chunk, count);
            }
        }
        return best;
    }

    private static IEnumerable<string> Words(string text) => Word().Matches(text.ToLowerInvariant()).Select(match => match.Value);

    // Letters and digits, the split FTS5's unicode61 tokenizer makes.
    [GeneratedRegex(@"[\p{L}\p{N}]+")]
    private static partial Regex Word();
}
