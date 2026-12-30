using StoneLasley.Application.Common.Interfaces;

namespace StoneLasley.Infrastructure.Fakes;

/// <summary>Stands in for Hevy where there's no API key (E2E): a two-day split.</summary>
internal sealed class FakeHevy : IHevy
{
    private static PlannedSet[] Sets(int count, int reps, int? repsTo = null) =>
        [.. Enumerable.Repeat(new PlannedSet("normal", reps, repsTo, null, null), count)];

    public Task<HevyRoutines> CurrentRoutinesAsync(CancellationToken cancellationToken) =>
        Task.FromResult(new HevyRoutines(HevyStatus.Ok,
        [
            new Routine("fixture-push", "Fixture push",
            [
                new PlannedExercise("Bench Press (Barbell)", null, 150, [new PlannedSet("warmup", 12, null, null, null), .. Sets(3, 6, 8)]),
                new PlannedExercise("Lateral Raise (Dumbbell)", 0, 60, Sets(3, 15)),
                new PlannedExercise("Triceps Pushdown", 0, 60, Sets(3, 12)),
            ]),
            new Routine("fixture-legs", "Fixture legs",
            [
                new PlannedExercise("Squat (Barbell)", null, 180, Sets(4, 5)),
                new PlannedExercise("Plank", null, null, [new PlannedSet("normal", null, null, 60, null)]),
            ]),
        ]));
}
