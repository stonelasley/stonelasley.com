import { z } from "zod";

// The delivery numbers on /lab, computed from public GitHub API responses. Pure; lib/lab.ts does the fetching.

/** A page of `GET /search/issues` results for PRs. */
export const searchPageSchema = z.object({
  total_count: z.number(),
  incomplete_results: z.boolean(),
  items: z.array(
    z.object({
      created_at: z.string(), // when the PR was opened
      pull_request: z.object({ merged_at: z.string().nullable() }),
    })
  ),
});

/** A page of `GET /repos/{repo}/commits`. */
export const commitsPageSchema = z.array(z.object({ commit: z.object({ message: z.string() }) }));

/** A page of `GET /repos/{repo}/actions/workflows/{file}/runs`. */
export const workflowRunsPageSchema = z.object({
  workflow_runs: z.array(z.object({ conclusion: z.string().nullable() })),
});

export type MergedPr = z.infer<typeof searchPageSchema>["items"][number];

// The line Claude Code adds to every commit it writes. A squash merge keeps the lines of the commits in it.
const AGENT_TRAILER = /^Claude-Session:\s*\S/m;

/** How many commits have a `Claude-Session:` line anywhere in their message, out of all of them. */
export function agentCommits(messages: string[]): { tagged: number; total: number } {
  return {
    tagged: messages.filter((message) => AGENT_TRAILER.test(message)).length,
    total: messages.length,
  };
}

/** The median time from opened to merged, in milliseconds; null when no PR was merged. */
export function medianTimeToMerge(prs: MergedPr[]): number | null {
  const durations = prs
    .flatMap(({ created_at, pull_request }) =>
      pull_request.merged_at ? [Date.parse(pull_request.merged_at) - Date.parse(created_at)] : []
    )
    .sort((a, b) => a - b);
  if (durations.length === 0) return null;
  const middle = Math.floor(durations.length / 2);
  return durations.length % 2 === 1
    ? durations[middle]
    : (durations[middle - 1] + durations[middle]) / 2;
}

// A cancelled or skipped run says nothing about the code, so it's neither a pass nor a failure.
const FAILED = new Set(["failure", "timed_out", "startup_failure"]);

/** Completed runs by result: passed, failed, and the rest (cancelled, skipped and the like). */
export function tallyRuns(conclusions: (string | null)[]): {
  passed: number;
  failed: number;
  other: number;
} {
  const passed = conclusions.filter((c) => c === "success").length;
  const failed = conclusions.filter((c) => c !== null && FAILED.has(c)).length;
  return { passed, failed, other: conclusions.length - passed - failed };
}

/** The first day of a window of `days` ending at `asOf`, as YYYY-MM-DD in UTC (search's `merged:>=`). */
export function windowStart(asOf: Date, days: number): string {
  return new Date(asOf.getTime() - days * 86_400_000).toISOString().slice(0, 10);
}

/** A duration at the precision a reader needs: "under a minute", "42 min", "3 h 5 min", "2 days 4 h". */
export function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return rest ? `${hours} h ${rest} min` : `${hours} h`;
  }
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  const dayText = `${days} ${days === 1 ? "day" : "days"}`;
  return rest ? `${dayText} ${rest} h` : dayText;
}
