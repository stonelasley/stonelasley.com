import { describe, expect, it } from "vitest";
import {
  agentCommits,
  commitsPageSchema,
  formatDuration,
  medianTimeToMerge,
  searchPageSchema,
  tallyRuns,
  windowStart,
  workflowRunsPageSchema,
} from "./delivery";

// Trimmed from real GitHub API answers for this repo, extra fields kept to show the schemas ignore them.
const searchResponse = {
  total_count: 2,
  incomplete_results: false,
  items: [
    {
      number: 129,
      state: "closed",
      created_at: "2026-12-04T20:33:53Z",
      closed_at: "2026-12-04T20:39:10Z",
      pull_request: {
        url: "https://api.github.com/repos/stonelasley/stonelasley.com/pulls/129",
        merged_at: "2026-12-04T20:39:10Z",
      },
    },
    {
      number: 128,
      state: "closed",
      created_at: "2026-12-03T09:00:00Z",
      closed_at: "2026-12-03T12:00:00Z",
      pull_request: { merged_at: "2026-12-03T12:00:00Z" },
    },
  ],
};

const commitsResponse = [
  {
    sha: "69547ef",
    commit: {
      message:
        "feat: count visits by default (#129)\n\nBody.\n\nClaude-Session: https://claude.ai/code/session_01",
      author: { name: "Stone C. Lasley" },
    },
  },
  {
    sha: "6dd7f6d",
    // A squash merge whose trailer sits mid-message, ahead of the commits squashed into it.
    commit: {
      message:
        "feat: Instagram (#50)\n\n- api: the token\nClaude-Session: https://claude.ai/code/session_02\n\n* docs: contract (#53)",
    },
  },
  { sha: "a1b2c3d", commit: { message: "feat: add a web manifest (#124)\n\nNo trailer here." } },
  { sha: "e4f5a6b", commit: { message: "docs: mention Claude-Session: in prose, not as a line" } },
];

const runsResponse = {
  total_count: 136,
  workflow_runs: [
    { id: 1, name: "PR Gate", conclusion: "success", run_attempt: 1 },
    { id: 2, name: "PR Gate", conclusion: "failure", run_attempt: 1 },
    { id: 3, name: "PR Gate", conclusion: "success", run_attempt: 2 },
    { id: 4, name: "PR Gate", conclusion: "cancelled", run_attempt: 1 },
    { id: 5, name: "PR Gate", conclusion: "timed_out", run_attempt: 1 },
  ],
};

describe("agentCommits", () => {
  it("counts commits with a Claude-Session: line anywhere in the message", () => {
    const messages = commitsPageSchema.parse(commitsResponse).map((item) => item.commit.message);
    expect(agentCommits(messages)).toEqual({ tagged: 2, total: 4 });
  });

  it("needs a value after the colon", () => {
    expect(agentCommits(["fix: x\n\nClaude-Session:"]).tagged).toBe(0);
  });
});

describe("medianTimeToMerge", () => {
  const pr = (created: string, merged: string | null) => ({
    created_at: created,
    pull_request: { merged_at: merged },
  });

  it("takes the middle value, or the mean of the middle two", () => {
    const prs = searchPageSchema.parse(searchResponse).items;
    // 5 min 17 s and 3 h.
    expect(medianTimeToMerge(prs)).toBe((317_000 + 10_800_000) / 2);
    expect(
      medianTimeToMerge([
        pr("2026-12-01T00:00:00Z", "2026-12-01T00:10:00Z"),
        pr("2026-12-01T00:00:00Z", "2026-12-01T05:00:00Z"),
        pr("2026-12-01T00:00:00Z", "2026-12-01T01:00:00Z"),
      ])
    ).toBe(3_600_000);
  });

  it("leaves out a PR with no merge time, and is null with none", () => {
    expect(medianTimeToMerge([pr("2026-12-01T00:00:00Z", null)])).toBeNull();
    expect(medianTimeToMerge([])).toBeNull();
  });
});

describe("tallyRuns", () => {
  it("counts timeouts as failures and cancelled runs as neither", () => {
    const runs = workflowRunsPageSchema.parse(runsResponse).workflow_runs;
    expect(tallyRuns(runs.map((run) => run.conclusion))).toEqual({
      passed: 2,
      failed: 2,
      other: 1,
    });
  });
});

describe("windowStart", () => {
  it("is the UTC day the window opens", () => {
    expect(windowStart(new Date("2026-12-18T12:59:14Z"), 90)).toBe("2026-09-19");
  });
});

describe("formatDuration", () => {
  it.each([
    [20_000, "under a minute"],
    [42 * 60_000, "42 min"],
    [60 * 60_000, "1 h"],
    [4_967_500, "1 h 23 min"],
    [24 * 3_600_000, "1 day"],
    [52 * 3_600_000, "2 days 4 h"],
  ])("%i ms reads %s", (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });
});
