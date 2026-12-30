using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Options;
using StoneLasley.Application.Common.Interfaces;

namespace StoneLasley.Infrastructure.Hevy;

public sealed class HevyOptions
{
    public const string SectionName = "Hevy";

    /// <summary>The named HttpClient that talks to Hevy, so tests can stand in for it.</summary>
    public const string HttpClientName = "Hevy";

    /// <summary>From hevy.com/settings?developer, which needs Hevy Pro. Without it nothing syncs.</summary>
    public string ApiKey { get; set; } = string.Empty;

    /// <summary>The one routine folder the site shows.</summary>
    public string Folder { get; set; } = "Current split";

    /// <summary>Use fixture routines instead of Hevy (E2E). Never in a deployed environment.</summary>
    public bool Fake { get; set; }
}

/// <summary>api.hevyapp.com (docs at https://api.hevyapp.com/docs): routine folders and routines, 10 to a page.</summary>
internal sealed partial class HevyApi(HttpClient http, IOptions<HevyOptions> options) : IHevy
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower };

    public async Task<HevyRoutines> CurrentRoutinesAsync(CancellationToken cancellationToken)
    {
        if (string.IsNullOrEmpty(options.Value.ApiKey))
        {
            return new HevyRoutines(HevyStatus.NoKey, []);
        }

        var folders = await AllAsync<FolderPage, Folder>("routine_folders", page => page.RoutineFolders, cancellationToken);
        var name = options.Value.Folder.Trim();
        if (folders.FirstOrDefault(folder => string.Equals(folder.Title.Trim(), name, StringComparison.OrdinalIgnoreCase)) is not { } current)
        {
            return new HevyRoutines(HevyStatus.NoFolder, []);
        }

        var routines = await AllAsync<RoutinePage, HevyRoutine>("routines", page => page.Routines, cancellationToken);
        return new HevyRoutines(HevyStatus.Ok,
        [
            .. routines.Where(routine => routine.FolderId == current.Id).OrderBy(Day).Select(ToRoutine),
        ]);
    }

    private async Task<List<TItem>> AllAsync<TPage, TItem>(string path, Func<TPage, IReadOnlyList<TItem>> items, CancellationToken cancellationToken)
        where TPage : Page
    {
        var all = new List<TItem>();
        var pages = 1;
        for (var number = 1; number <= pages; number++)
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, $"{path}?page={number}&pageSize=10");
            request.Headers.Add("api-key", options.Value.ApiKey);
            using var response = await http.SendAsync(request, cancellationToken);
            response.EnsureSuccessStatusCode();
            var page = await response.Content.ReadFromJsonAsync<TPage>(Json, cancellationToken)
                ?? throw new InvalidOperationException($"Hevy returned no {path}.");
            all.AddRange(items(page));
            pages = page.PageCount;
        }
        return all;
    }

    // Hevy lists routines newest first and has no field for their order in the app, so the number Stone starts a title
    // with ("2 Mon · Back") decides. Routines without one follow, in Hevy's order.
    private static int Day(HevyRoutine routine) =>
        LeadingNumber().Match(routine.Title) is { Success: true } match ? int.Parse(match.ValueSpan, CultureInfo.InvariantCulture) : int.MaxValue;

    [GeneratedRegex(@"(?<=^\s*)[0-9]{1,4}(?![0-9])")]
    private static partial Regex LeadingNumber();

    private static Routine ToRoutine(HevyRoutine routine) =>
        new(routine.Id, routine.Title,
        [
            .. routine.Exercises.OrderBy(exercise => exercise.Index).Select(exercise => new PlannedExercise(
                exercise.Title, exercise.SupersetId, exercise.RestSeconds, [.. exercise.Sets.OrderBy(set => set.Index).Select(ToSet)])),
        ]);

    private static PlannedSet ToSet(HevySet set)
    {
        // A range with only one end is a fixed count, and Hevy saves an empty one as 0.
        var low = set.RepRange?.Start ?? set.RepRange?.End ?? set.Reps;
        var high = set.RepRange?.End;
        return new PlannedSet(set.Type, low > 0 ? Whole(low) : null, low > 0 && high > low ? Whole(high) : null, Whole(set.DurationSeconds), Whole(set.DistanceMeters));
    }

    private static int? Whole(double? value) => value is { } number ? (int)Math.Round(number) : null;

    private abstract record Page(int PageCount);

    private sealed record FolderPage(int PageCount, IReadOnlyList<Folder> RoutineFolders) : Page(PageCount);

    private sealed record Folder(long Id, string Title);

    private sealed record RoutinePage(int PageCount, IReadOnlyList<HevyRoutine> Routines) : Page(PageCount);

    private sealed record HevyRoutine(string Id, string Title, long? FolderId, IReadOnlyList<HevyExercise> Exercises);

    // Hevy also sends each exercise's notes and each set's weight_kg. They aren't read, so they can't be published.
    private sealed record HevyExercise(int Index, string Title, int? SupersetId, int? RestSeconds, IReadOnlyList<HevySet> Sets);

    private sealed record HevySet(int Index, string Type, double? Reps, RepRange? RepRange, double? DurationSeconds, double? DistanceMeters);

    private sealed record RepRange(double? Start, double? End);
}
