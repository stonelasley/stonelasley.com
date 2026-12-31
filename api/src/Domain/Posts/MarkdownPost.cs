using System.Globalization;
using System.Text.RegularExpressions;
using YamlDotNet.Core;
using YamlDotNet.Serialization;
using YamlDotNet.Serialization.NamingConventions;

namespace StoneLasley.Domain.Posts;

public sealed record MarkdownPostResult(Post? Post, IReadOnlyList<string> Errors);

/// <summary>
/// Reads a Post from Markdown with YAML frontmatter, as authored in the content repo (ADR 0002).
/// </summary>
public static partial class MarkdownPost
{
    private static readonly IDeserializer Yaml = new DeserializerBuilder()
        .WithNamingConvention(CamelCaseNamingConvention.Instance)
        .IgnoreUnmatchedProperties()
        .Build();

    public static MarkdownPostResult Parse(string markdown)
    {
        var text = markdown.ReplaceLineEndings("\n");
        var match = FrontmatterPattern().Match(text);
        if (!match.Success)
        {
            return Failed("The Post must start with a frontmatter block between '---' lines.");
        }

        Frontmatter? frontmatter;
        try
        {
            frontmatter = Yaml.Deserialize<Frontmatter>(match.Groups["yaml"].Value);
        }
        catch (YamlException exception)
        {
            return Failed($"The frontmatter is not valid YAML: {exception.Message}");
        }
        frontmatter ??= new Frontmatter();

        var errors = new List<string>();

        var id = frontmatter.Id?.Trim();
        if (id is null || !UlidPattern().IsMatch(id))
        {
            errors.Add("'id' must be a ULID.");
        }

        var title = frontmatter.Title?.Trim();
        if (string.IsNullOrEmpty(title))
        {
            errors.Add("'title' is required.");
        }

        var slug = frontmatter.Slug?.Trim();
        if (slug is null || !SlugPattern().IsMatch(slug))
        {
            errors.Add("'slug' must be lowercase letters, digits and single hyphens.");
        }

        if (!ContentAreas.TryParse(frontmatter.Area?.Trim(), out var area))
        {
            errors.Add($"'area' must be one of: {string.Join(", ", ContentAreas.All.Select(a => a.Slug()))}.");
        }

        if (!DateOnly.TryParseExact(frontmatter.Date?.Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date))
        {
            errors.Add("'date' must be a date in the form YYYY-MM-DD.");
        }

        var tags = (frontmatter.Tags ?? []).Select(t => t?.Trim() ?? string.Empty).ToList();
        if (tags.Any(string.IsNullOrEmpty))
        {
            errors.Add("'tags' must not contain empty values.");
        }

        var audience = ReadAudience(frontmatter.Audience);
        if (audience is null)
        {
            errors.Add("'audience' must be public, clients, a Client's ULID, or a list of them.");
        }

        PostStatus status = default;
        switch (frontmatter.Status?.Trim())
        {
            case "published":
                status = PostStatus.Published;
                break;
            case "draft":
                status = PostStatus.Draft;
                break;
            default:
                errors.Add("'status' must be 'published' or 'draft'.");
                break;
        }

        var body = match.Groups["body"].Value.Trim('\n');

        // `area` is only meaningful when it parsed, so check it again rather than trusting the default.
        var hasArea = ContentAreas.TryParse(frontmatter.Area?.Trim(), out _);
        var recipe = hasArea && area == ContentArea.Recipes ? ReadRecipe(frontmatter, body, errors) : null;
        var watch = hasArea && area == ContentArea.Watches ? ReadWatch(frontmatter, errors) : null;

        if (errors.Count > 0)
        {
            return new MarkdownPostResult(null, errors);
        }

        var post = new Post(id!, title!, slug!, area, date, tags, audience!, status, body, recipe, watch);
        return new MarkdownPostResult(post, []);
    }

    // One value, or a list of Clients' ULIDs. A list can't hold public or clients: it would be unclear who that leaves out.
    private static Audience? ReadAudience(object? value) => value switch
    {
        string text => text.Trim() switch
        {
            "public" => Audience.Public,
            "clients" => Audience.Clients,
            var ulid when UlidPattern().IsMatch(ulid) => Audience.ForClients(ulid),
            _ => null,
        },
        List<object?> { Count: > 0 } list when list.All(item => item is string ulid && UlidPattern().IsMatch(ulid)) =>
            Audience.ForClients(list.Cast<string>()),
        _ => null,
    };

    private static MarkdownPostResult Failed(string error) => new(null, [error]);

    [GeneratedRegex(@"\A---\n(?<yaml>.*?)\n---(?:\n(?<body>.*))?\z", RegexOptions.Singleline)]
    private static partial Regex FrontmatterPattern();

    // Canonical (uppercase) Crockford base32, 26 characters; a leading digit above 7 would overflow 128 bits.
    // Uppercase only, so the id in the file is byte-for-byte the id ingest matches on.
    [GeneratedRegex("^[0-7][0-9A-HJKMNP-TV-Z]{25}$")]
    private static partial Regex UlidPattern();

    [GeneratedRegex("^[a-z0-9]+(?:-[a-z0-9]+)*$")]
    private static partial Regex SlugPattern();

    private sealed class Frontmatter
    {
        public string? Id { get; set; }
        public string? Title { get; set; }
        public string? Slug { get; set; }
        public string? Area { get; set; }
        public string? Date { get; set; }
        public List<string?>? Tags { get; set; }
        public object? Audience { get; set; } // a string, or a list of them
        public string? Status { get; set; }

        // Recipe typed core
        public string? PrepTimeMin { get; set; }
        public string? CookTimeMin { get; set; }
        public string? RestTimeMin { get; set; }
        public string? Servings { get; set; }
        public string? Difficulty { get; set; }
        public string? OvenTempC { get; set; }
        public List<IngredientFrontmatter?>? Ingredients { get; set; }

        // Watch typed core
        public string? Make { get; set; }
        public string? Reference { get; set; }
        public string? ModelName { get; set; }
        public List<string?>? Variants { get; set; }
        public string? ProductionStart { get; set; }
        public string? ProductionEnd { get; set; }
        public string? CaseDiameterMm { get; set; }
        public string? Calibre { get; set; }
        public string? CaseMaterial { get; set; }
        public string? WaterResistanceM { get; set; }
        public string? Concept { get; set; }
        public string? BasedOn { get; set; }
    }
}
