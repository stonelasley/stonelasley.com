namespace StoneLasley.Application.Common.Interfaces;

/// <summary>
/// Some sets of an exercise. <paramref name="Type"/> is Hevy's: normal, warmup, dropset or failure. A fixed rep count
/// has no <paramref name="RepsTo"/>; a set for time or distance has no reps.
/// </summary>
public sealed record PlannedSet(string Type, int? Reps, int? RepsTo, int? DurationSeconds, int? DistanceMeters);

/// <summary>One exercise of a routine. Those sharing a <paramref name="Superset"/> are done together.</summary>
public sealed record PlannedExercise(string Name, int? Superset, int? RestSeconds, IReadOnlyList<PlannedSet> Sets);

public sealed record Routine(string Id, string Title, IReadOnlyList<PlannedExercise> Exercises);

public enum HevyStatus
{
    Ok,
    NoKey,
    NoFolder,
}

public sealed record HevyRoutines(HevyStatus Status, IReadOnlyList<Routine> Routines);

/// <summary>Stone's Hevy account.</summary>
public interface IHevy
{
    /// <summary>
    /// The routines in the one folder the site may show. Weights and notes are left behind here: notes can hold
    /// health details, and other folders can hold anything.
    /// </summary>
    Task<HevyRoutines> CurrentRoutinesAsync(CancellationToken cancellationToken);
}
