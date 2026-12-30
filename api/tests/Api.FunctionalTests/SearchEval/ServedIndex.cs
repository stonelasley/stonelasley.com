namespace StoneLasley.Api.FunctionalTests.SearchEval;

/// <summary>A Post the eval ingested and expects the vector leg to serve.</summary>
public sealed record SeededPost(string Slug, string Title);

/// <summary>
/// Whether the vector index serves every seeded Post. A stored vector can be fetched by id before queries see it, and
/// replicas can disagree for a while after a write. Each chunk starts with its Post's title, so a Post is served when a
/// vector search for its title finds it.
/// </summary>
public sealed class ServedIndex(Func<string, Task<IReadOnlyList<string>>> search, IReadOnlyList<SeededPost> posts)
{
    // The remote binding drops a request now and then; only a search that keeps failing says something about the index.
    private const int Attempts = 3;

    /// <summary>
    /// Waits until two passes in a row find every Post and rank <paramref name="queries"/> the same. Every pass checks
    /// every Post again: one that was found can go missing (#174). <paramref name="pauseOrTimeOut"/> runs between
    /// passes with what is still wrong, and throws to give up.
    /// </summary>
    public async Task WaitAsync(IReadOnlyList<string> queries, Func<string, Task> pauseOrTimeOut)
    {
        string? previous = null;
        string? lastMissing = null;
        while (true)
        {
            var pass = await RankAsync(queries);
            var missing = await MissingAsync();
            if (missing.Count > 0)
            {
                previous = null;
                lastMissing = Describe(missing);
                await pauseOrTimeOut(lastMissing);
                continue;
            }
            if (pass is not null && pass == previous)
            {
                return;
            }
            previous = pass;
            // A Post that comes and goes can be back by the last pass, so still name it.
            await pauseOrTimeOut(lastMissing is null ? "vector rankings did not settle" : $"vector rankings did not settle; earlier, {lastMissing}");
        }
    }

    /// <summary>The slugs of the Posts one pass of title searches doesn't find.</summary>
    public async Task<IReadOnlyList<string>> MissingAsync()
    {
        var missing = new List<string>();
        foreach (var post in posts)
        {
            if (await TrySearchAsync(post.Title) is not { } slugs || !slugs.Contains(post.Slug))
            {
                missing.Add(post.Slug);
            }
        }
        return missing;
    }

    public string Describe(IReadOnlyList<string> missing) =>
        $"{missing.Count} of {posts.Count} Posts were not queryable: {string.Join(", ", missing)}";

    // Null when a query couldn't be searched, so the pass can't be compared with another.
    private async Task<string?> RankAsync(IReadOnlyList<string> queries)
    {
        var rankings = new List<string>();
        foreach (var query in queries)
        {
            if (await TrySearchAsync(query) is not { } slugs)
            {
                return null;
            }
            rankings.Add(string.Join(",", slugs));
        }
        return string.Join("\n", rankings);
    }

    private async Task<IReadOnlyList<string>?> TrySearchAsync(string query)
    {
        for (var attempt = 0; attempt < Attempts; attempt++)
        {
            try
            {
                return await search(query);
            }
            catch (HttpRequestException)
            {
                // Search again.
            }
        }
        return null;
    }
}
