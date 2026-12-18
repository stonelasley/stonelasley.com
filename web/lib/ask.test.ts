import { describe, expect, it } from "vitest";
import { answerParts } from "./ask";

const squat = { number: 1, title: "Squat notes", url: "/training/squat-notes" };
const bench = { number: 2, title: "Bench notes", url: "/training/bench-notes" };

describe("answerParts", () => {
  it("splits an answer at its markers, each standing for its source", () => {
    expect(answerParts("Brace first [1]. Then press [2].", [squat, bench])).toEqual([
      { text: "Brace first " },
      { source: squat },
      { text: ". Then press " },
      { source: bench },
      { text: "." },
    ]);
  });

  it("keeps adjacent markers apart", () => {
    expect(answerParts("Both say so [1][2].", [squat, bench])).toEqual([
      { text: "Both say so " },
      { source: squat },
      { source: bench },
      { text: "." },
    ]);
  });

  it("drops a marker that names no source, with the space before it", () => {
    expect(answerParts("Brace first [3].", [squat])).toEqual([{ text: "Brace first." }]);
  });

  it("leaves an answer without markers whole", () => {
    expect(answerParts("I couldn't find that on this site.", [])).toEqual([
      { text: "I couldn't find that on this site." },
    ]);
  });
});
