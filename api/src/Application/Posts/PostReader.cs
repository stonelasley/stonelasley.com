using System.Text.Json;
using Microsoft.Extensions.Options;
using StoneLasley.Application.Common.Interfaces;
using StoneLasley.Domain.Posts;

namespace StoneLasley.Application.Posts;

// Macros: as on PostDetail, so a Recipe card can show them without reading the Post.
public sealed record PostSummary(
    string Id, string Title, string Slug, string Area, string Date, IReadOnlyList<string> Tags, string Excerpt, string? Hero,
    WatchSummary? Watch, bool Draft,
    Macros? Macros = null);

/// <summary>Site:ShowDrafts is on for preview only, where Drafts are reviewed in place with a badge.</summary>
public sealed class SiteOptions
{
    public const string SectionName = "Site";

    public bool ShowDrafts { get; set; }
}

/// <summary>What the Watches index shows and filters on, and the variants a Concept may be based on.</summary>
public sealed record WatchSummary(string Make, string? Reference, string? ModelName, IReadOnlyList<int> Decades, bool Concept, IReadOnlyList<string> Variants)
{
    public static WatchSummary? Of(Watch? watch, int currentYear) =>
        watch is null ? null : new WatchSummary(watch.Make, watch.Reference, watch.ModelName, watch.Decades(currentYear), watch.Concept, watch.Variants);
}

public sealed record WatchFacets(IReadOnlyList<string> Makes, IReadOnlyList<string> ModelNames, IReadOnlyList<int> Decades);

// Macros: a Recipe's macros per serving, computed from the stored foods (ADR 0007). Null when an ingredient that counts
// isn't declared, and outside Recipes.
public sealed record PostDetail(
    string Id, string Title, string Slug, string Area, string Date, IReadOnlyList<string> Tags, string Excerpt, string Body, Recipe? Recipe, Watch? Watch,
    bool AudiencePublic,
    bool Draft,
    Macros? Macros = null);

/// <summary>
/// A Private Post as the owner's list of Clients shows it. ClientId is null for the shared Clients library. A Post for
/// several named Clients is listed once for each.
/// </summary>
public sealed record PrivatePost(string? ClientId, string Title, string Slug, string Area, string Date, bool Draft);

public sealed record AreaDetail(string Slug, string? Intro);

/// <summary>
/// Public reads: published Posts whose Audience is Public.
/// </summary>
public sealed class PostReader(ID1Database database, TimeProvider clock, IOptions<SiteOptions> site)
{
    // Published Posts, and Drafts too where the site shows them (preview).
    private string Visible => site.Value.ShowDrafts
        ? $"status IN ('{PostColumns.PublishedStatus}', '{PostColumns.DraftStatus}')"
        : $"status = '{PostColumns.PublishedStatus}'";

    private string PublicAndPublished => $"audience = '{PostColumns.PublicAudience}' AND {Visible}";

    public Task<IReadOnlyList<PostSummary>> ListAsync(ContentArea area, CancellationToken cancellationToken) =>
        SummariesAsync($"WHERE area = ? AND {PublicAndPublished} ORDER BY date DESC, id DESC", [area.Slug()], cancellationToken);

    /// <summary>A Client's Private Posts: the shared Clients library and their own, newest first. No Public filler.</summary>
    public Task<IReadOnlyList<PostSummary>> PrivateForClientAsync(string clientId, CancellationToken cancellationToken) =>
        SummariesAsync(
            $"WHERE {Visible} AND (audience = ? OR instr(audience, ?) > 0) ORDER BY date DESC, id DESC",
            [Audience.Clients.Stored, clientId],
            cancellationToken);

    /// <summary>Every Private Post, whoever it's for, newest first. Only the owner may see this.</summary>
    public async Task<IReadOnlyList<PrivatePost>> AllPrivateAsync(CancellationToken cancellationToken)
    {
        var rows = await database.QueryAsync(
            $"SELECT title, slug, area, date, status, audience FROM posts WHERE {Visible} AND audience <> ? ORDER BY date DESC, id DESC",
            [Audience.Public.Stored],
            cancellationToken);
        return [.. rows.SelectMany(row => Audience.FromStored(Text(row, "audience")).ClientIds.DefaultIfEmpty<string?>(null).Select(clientId => new PrivatePost(
            clientId, Text(row, "title"), Text(row, "slug"), Text(row, "area"), Text(row, "date"),
            Text(row, "status") == PostColumns.DraftStatus)))];
    }

    /// <summary>The newest public, published Posts, across every area or within one. Never Drafts, even on preview.</summary>
    public Task<IReadOnlyList<PostSummary>> LatestAsync(ContentArea? area, int limit, CancellationToken cancellationToken)
    {
        const string publicPublished = $"audience = '{PostColumns.PublicAudience}' AND status = '{PostColumns.PublishedStatus}'";
        return area is { } only
            ? SummariesAsync($"WHERE area = ? AND {publicPublished} ORDER BY date DESC, id DESC LIMIT ?", [only.Slug(), limit], cancellationToken)
            : SummariesAsync($"WHERE {publicPublished} ORDER BY date DESC, id DESC LIMIT ?", [limit], cancellationToken);
    }

    private async Task<IReadOnlyList<PostSummary>> SummariesAsync(string where, IReadOnlyList<object?> parameters, CancellationToken cancellationToken)
    {
        var rows = await database.QueryAsync(
            $"SELECT id, title, slug, area, date, tags, excerpt, hero, watch, recipe, status FROM posts {where}",
            parameters,
            cancellationToken);
        var recipes = rows.Select(PostColumns.RecipeFromRow).ToList();
        // One foods query for the whole list, and none when it holds no Recipe.
        var foods = recipes.Any(recipe => recipe is not null) ? await FoodsAsync(cancellationToken) : null;
        return [.. rows.Select((row, i) => new PostSummary(
            Text(row, "id"), Text(row, "title"), Text(row, "slug"), Text(row, "area"), Text(row, "date"), Tags(row), Text(row, "excerpt"), PostColumns.HeroFromRow(row),
            WatchSummary.Of(PostColumns.WatchFromRow(row), clock.GetUtcNow().Year),
            Text(row, "status") == PostColumns.DraftStatus,
            foods is null ? null : recipes[i]?.MacrosPerServing(foods)))];
    }

    private async Task<Foods> FoodsAsync(CancellationToken cancellationToken) =>
        new((await database.QueryAsync(PostColumns.SelectFoods, cancellationToken: cancellationToken)).Select(PostColumns.FoodFromRow));

    /// <summary>
    /// A published Post the reader may see: Public, or, for an unlocked Client, the Clients library and that
    /// Posts that name that Client, or for the owner any Post.
    /// </summary>
    public async Task<PostDetail?> FindAsync(ContentArea area, string slug, string? clientId, bool owner, CancellationToken cancellationToken)
    {
        var rows = await database.QueryAsync(
            $"""
            SELECT id, title, slug, area, date, tags, excerpt, body, recipe, watch, audience, status FROM posts
            WHERE area = ? AND slug = ? AND {Visible}
              AND (? = 1 OR audience IN (?, ?) OR instr(audience, ?) > 0)
            """,
            [
                area.Slug(),
                slug,
                owner ? 1 : 0,
                Audience.Public.Stored,
                clientId is null ? Audience.Public.Stored : Audience.Clients.Stored,
                clientId, // null matches nothing: instr with NULL is NULL
            ],
            cancellationToken);
        if (rows.Count == 0)
        {
            return null;
        }

        var row = rows[0];
        var recipe = PostColumns.RecipeFromRow(row);
        var macros = recipe is null ? null : recipe.MacrosPerServing(await FoodsAsync(cancellationToken));
        return new PostDetail(
            Text(row, "id"), Text(row, "title"), Text(row, "slug"), Text(row, "area"), Text(row, "date"), Tags(row), Text(row, "excerpt"), Text(row, "body"), recipe, PostColumns.WatchFromRow(row),
            Text(row, "audience") == Audience.Public.Stored,
            Text(row, "status") == PostColumns.DraftStatus,
            macros);
    }

    /// <summary>The Watches index filters: every make, model name and production decade in use. Make Posts add only their make.</summary>
    public async Task<WatchFacets> WatchFacetsAsync(CancellationToken cancellationToken)
    {
        var watches = (await ListAsync(ContentArea.Watches, cancellationToken)).Select(post => post.Watch).OfType<WatchSummary>().ToList();
        return new WatchFacets(
            [.. watches.Select(w => w.Make).Distinct().Order(StringComparer.Ordinal)],
            [.. watches.Select(w => w.ModelName).OfType<string>().Distinct().Order(StringComparer.Ordinal)],
            [.. watches.SelectMany(w => w.Decades).Distinct().Order()]);
    }

    public async Task<AreaDetail> AreaAsync(ContentArea area, CancellationToken cancellationToken)
    {
        var rows = await database.QueryAsync("SELECT intro FROM area_intros WHERE area = ?", [area.Slug()], cancellationToken);
        return new AreaDetail(area.Slug(), rows.Count == 0 ? null : Text(rows[0], "intro"));
    }

    private static string Text(JsonElement row, string column) => row.GetProperty(column).GetString()!;

    private static List<string> Tags(JsonElement row) => JsonSerializer.Deserialize<List<string>>(Text(row, "tags"))!;
}
