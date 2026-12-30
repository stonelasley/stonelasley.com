import type { PlannedExercise, PlannedSet } from "./api";
import { formatMinutes } from "./recipe";

const TYPE_LABELS: Record<string, string> = {
  warmup: "warm-up",
  dropset: "drop set",
  failure: "to failure",
};

/** "45 s", "2 min", "2 min 30 s", "1 hr 5 min". */
export function formatSeconds(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const rest = seconds % 60;
  const minutes = formatMinutes(Math.floor(seconds / 60));
  return rest === 0 ? minutes : `${minutes} ${rest} s`;
}

// What one set asks for: "8–12", "5", "45 s", "400 m", "5 km in 25 min", or nothing.
function target(set: PlannedSet): string {
  if (set.reps != null) return set.repsTo != null ? `${set.reps}–${set.repsTo}` : String(set.reps);
  const distance =
    set.distanceMeters == null
      ? null
      : set.distanceMeters >= 1000
        ? `${set.distanceMeters / 1000} km`
        : `${set.distanceMeters} m`;
  const time = set.durationSeconds == null ? null : formatSeconds(set.durationSeconds);
  return distance && time ? `${distance} in ${time}` : (distance ?? time ?? "");
}

/** An exercise's sets the way a lifter reads them, one line per run of equal sets: "1 × 12 warm-up", "3 × 8–12". */
export function setLines(sets: PlannedSet[]): string[] {
  const runs: { count: number; target: string; label: string }[] = [];
  for (const set of sets) {
    const next = { count: 1, target: target(set), label: TYPE_LABELS[set.type] ?? "" };
    const last = runs.at(-1);
    if (last && last.target === next.target && last.label === next.label) last.count++;
    else runs.push(next);
  }
  return runs.map(({ count, target, label }) => {
    const amount = target ? `${count} × ${target}` : `${count} ${count === 1 ? "set" : "sets"}`;
    return label ? `${amount} ${label}` : amount;
  });
}

/** Each exercise's superset letter, in order of appearance, or null. A superset of one isn't one. */
export function supersetLetters(exercises: PlannedExercise[]): (string | null)[] {
  const ids = exercises.map((exercise) => exercise.superset);
  const shared = [...new Set(ids)].filter(
    (id) => id != null && ids.indexOf(id) !== ids.lastIndexOf(id)
  );
  return ids.map((id) =>
    shared.includes(id) ? String.fromCharCode(65 + shared.indexOf(id)) : null
  );
}
