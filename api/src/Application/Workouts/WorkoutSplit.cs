using System.Text.Json;
using StoneLasley.Application.Common;
using StoneLasley.Application.Common.Interfaces;

namespace StoneLasley.Application.Workouts;

/// <summary>The routines Stone is training now, and when they were last read from Hevy (null before the first sync).</summary>
public sealed record CurrentSplit(DateTimeOffset? SyncedAt, IReadOnlyList<Routine> Routines);

/// <summary>
/// Keeps the current split cached in D1's meta table. The API runs no background jobs, so a GitHub Actions cron calls
/// <see cref="SyncAsync"/>.
/// </summary>
public sealed class WorkoutSplit(MetaStore meta, IHevy hevy, ISiteRevalidator site, TimeProvider clock)
{
    private const string Key = "hevy_split";

    /// <summary>Re-reads the split and revalidates the site. Unless Hevy answered with the folder, the last split stays.</summary>
    public async Task<HevyStatus> SyncAsync(CancellationToken cancellationToken)
    {
        var (status, routines) = await hevy.CurrentRoutinesAsync(cancellationToken);
        if (status == HevyStatus.Ok)
        {
            await meta.PutAsync(Key, JsonSerializer.Serialize(new CurrentSplit(clock.GetUtcNow(), routines)), cancellationToken);
            await site.RevalidateAsync(cancellationToken);
        }
        return status;
    }

    public async Task<CurrentSplit> CurrentAsync(CancellationToken cancellationToken) =>
        await meta.GetAsync(Key, cancellationToken) is { } json ? JsonSerializer.Deserialize<CurrentSplit>(json)! : new CurrentSplit(null, []);
}
