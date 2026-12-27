using System.Globalization;
using System.Text.RegularExpressions;

namespace StoneLasley.Domain.Posts;

/// <summary>
/// The numbers a Recipe's author marks as scaling with the batch, by wrapping each and its unit in braces in the
/// ingredient notes and the body: "{60 g}", "{3 full sheets}", "{6}", "{1–2 tbsp}". The site scales them; everything
/// else reads them without their braces.
/// </summary>
public static partial class Amounts
{
    /// <summary>
    /// Each braced text that isn't an amount. The site would show it braces and all, so ingest fails on it. Repeats
    /// <c>parseAmount</c>'s grammar in web/lib/recipe.ts: change both together.
    /// </summary>
    public static IEnumerable<string> Invalid(string text) =>
        Braced().Matches(text).Where(m => !IsAmount(m.Groups[1].Value)).Select(m => m.Value);

    /// <summary>The text as it reads at one batch: each amount without its braces.</summary>
    public static string Plain(string text) =>
        Braced().Replace(text, m => IsAmount(m.Groups[1].Value) ? m.Groups[1].Value.Trim() : m.Value);

    private static bool IsAmount(string text)
    {
        var match = Amount().Match(text);
        if (!match.Success)
        {
            return false;
        }
        var value = Number(match.Groups["value"].Value);
        var to = match.Groups["to"].Success ? Number(match.Groups["to"].Value) : (decimal?)null;
        return value > 0 && (to is null || to > value);
    }

    // A fraction (1/8), a whole with a vulgar fraction (1½, ½), or a decimal. 0 for a zero denominator, which fails.
    private static decimal Number(string text)
    {
        if (text.Split('/') is [var top, var bottom])
        {
            var denominator = decimal.Parse(bottom, CultureInfo.InvariantCulture);
            return denominator == 0 ? 0 : decimal.Parse(top, CultureInfo.InvariantCulture) / denominator;
        }
        if (Vulgar.TryGetValue(text[^1], out var fraction))
        {
            return (text.Length > 1 ? decimal.Parse(text[..^1], CultureInfo.InvariantCulture) : 0) + fraction;
        }
        return decimal.Parse(text, CultureInfo.InvariantCulture);
    }

    private static readonly Dictionary<char, decimal> Vulgar = new()
    {
        ['¼'] = 0.25m,
        ['½'] = 0.5m,
        ['¾'] = 0.75m,
        ['⅓'] = 1m / 3,
        ['⅔'] = 2m / 3,
        ['⅛'] = 0.125m,
        ['⅜'] = 0.375m,
        ['⅝'] = 0.625m,
        ['⅞'] = 0.875m,
    };

    // ASCII digits only, as in JavaScript: .NET's \d also matches other scripts' digits, which decimal.Parse refuses.
    private const string NumberPattern = @"[0-9]+/[0-9]+|[0-9]*[¼½¾⅓⅔⅛⅜⅝⅞]|[0-9]+(?:\.[0-9]+)?";

    [GeneratedRegex(@"\{([^{}\n]+)\}")]
    private static partial Regex Braced();

    [GeneratedRegex(@"^\s*(?<value>" + NumberPattern + @")(?:\s*[–-]\s*(?<to>" + NumberPattern + @"))?(?:\s*\S.*?)?\s*$")]
    private static partial Regex Amount();
}
