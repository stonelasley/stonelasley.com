import { describe, expect, it } from "vitest";
import type { PlannedExercise, PlannedSet } from "./api";
import { formatSeconds, setLines, supersetLetters } from "./workouts";

const set = (over: Partial<PlannedSet> = {}): PlannedSet => ({
  type: "normal",
  reps: null,
  repsTo: null,
  durationSeconds: null,
  distanceMeters: null,
  ...over,
});

describe("setLines", () => {
  it("groups equal sets and keeps warm-ups apart", () => {
    expect(
      setLines([
        set({ type: "warmup", reps: 12 }),
        set({ reps: 8, repsTo: 12 }),
        set({ reps: 8, repsTo: 12 }),
        set({ type: "failure", reps: 6 }),
      ])
    ).toEqual(["1 × 12 warm-up", "2 × 8–12", "1 × 6 to failure"]);
  });

  it("reads sets for time, for distance, and with no target", () => {
    expect(setLines([set({ durationSeconds: 45 })])).toEqual(["1 × 45 s"]);
    expect(setLines([set({ distanceMeters: 5000, durationSeconds: 1500 })])).toEqual([
      "1 × 5 km in 25 min",
    ]);
    expect(setLines([set(), set(), set()])).toEqual(["3 sets"]);
    expect(setLines([])).toEqual([]);
  });
});

describe("formatSeconds", () => {
  it("uses minutes from 60 seconds up", () => {
    expect([45, 120, 150].map(formatSeconds)).toEqual(["45 s", "2 min", "2 min 30 s"]);
  });
});

describe("supersetLetters", () => {
  it("letters exercises done together, and ignores a superset of one", () => {
    const exercise = (superset: number | null): PlannedExercise => ({
      name: "Row",
      superset,
      restSeconds: null,
      sets: [],
    });
    expect(supersetLetters([4, 4, null, 0, 2, 2].map(exercise))).toEqual([
      "A",
      "A",
      null,
      null,
      "B",
      "B",
    ]);
  });
});
