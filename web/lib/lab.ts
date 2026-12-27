import fs from "node:fs";
import https from "node:https";
import path from "node:path";
import { z } from "zod";
import { isAdrFile, parseAdr } from "./adrs";
import {
  agentCommits,
  commitsPageSchema,
  medianTimeToMerge,
  searchPageSchema,
  tallyRuns,
  windowStart,
  workflowRunsPageSchema,
  type MergedPr,
} from "./delivery";

// What /lab shows, gathered once by next.config.ts while the site builds and inlined as LAB_SNAPSHOT.
// Every page re-renders at runtime after /api/revalidate, and that function has neither ../docs nor a GitHub
// token. Baked in, a re-render shows exactly what the build saw, under the build's date.
// Relative imports only: next.config.ts loads this file, and the @/ alias doesn't resolve there.

export const REPO = "stonelasley/stonelasley.com";
export const REPO_URL = `https://github.com/${REPO}`;

// Days of merged PRs the median time to merge covers.
export const MERGE_WINDOW_DAYS = 90;

const adrSchema = z.object({
  number: z.number(),
  title: z.string(),
  status: z.string(),
  date: z.string(),
  file: z.string(),
});

const deliverySchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("fetched"),
    asOf: z.string(), // ISO timestamp of the fetch
    // Each is null when its request failed, so one bad answer blanks one number, not four.
    mergedPrs: z.number().nullable(),
    agentCommits: z.object({ tagged: z.number(), total: z.number() }).nullable(),
    timeToMerge: z
      .object({ medianMs: z.number().nullable(), prs: z.number(), since: z.string() })
      .nullable(),
    prGate: z.object({ passed: z.number(), failed: z.number(), other: z.number() }).nullable(),
  }),
  // Not asked for: dev, and E2E builds (LAB_DELIVERY=off), which never reach the network.
  z.object({ status: z.literal("skipped") }),
  // Asked for, but GitHub answered none of it.
  z.object({ status: z.literal("failed") }),
]);

export const labSnapshotSchema = z.object({
  adrs: z.array(adrSchema),
  delivery: deliverySchema,
});

export type LabSnapshot = z.infer<typeof labSnapshotSchema>;
export type Delivery = z.infer<typeof deliverySchema>;
export type FetchedDelivery = Extract<Delivery, { status: "fetched" }>;

/** The snapshot next.config.ts inlined. Read as `process.env.LAB_SNAPSHOT` literally, or Next can't inline it. */
export function readLabSnapshot(): LabSnapshot {
  const raw = process.env.LAB_SNAPSHOT;
  if (!raw) throw new Error("LAB_SNAPSHOT is not set; next.config.ts builds it.");
  return labSnapshotSchema.parse(JSON.parse(raw));
}

/** The ADRs in a docs/adr directory, by number. Fails when there are none, rather than show an empty log. */
export function readAdrs(dir: string) {
  const adrs = fs
    .readdirSync(dir)
    .filter(isAdrFile)
    .map((file) => parseAdr(file, fs.readFileSync(path.join(dir, file), "utf8")))
    .sort((a, b) => a.number - b.number);
  if (adrs.length === 0) throw new Error(`No ADRs in ${dir}`);
  return adrs;
}

export async function buildLabSnapshot({
  adrDir,
  fetchNumbers,
  now = new Date(),
}: {
  adrDir: string;
  fetchNumbers: boolean;
  now?: Date;
}): Promise<LabSnapshot> {
  const adrs = readAdrs(adrDir);
  if (!fetchNumbers) return { adrs, delivery: { status: "skipped" } };
  return { adrs, delivery: await fetchDelivery(githubGet(process.env.GITHUB_TOKEN), now) };
}

/** Reads one GitHub API path (with its query) and resolves to the parsed JSON body. */
export type GitHubGet = (pathAndQuery: string) => Promise<unknown>;

/**
 * The four numbers, from four or five requests in all: the unauthenticated limit is 60 an hour. A number
 * whose requests fail is null, and the warning says why; none at all is "failed".
 */
export async function fetchDelivery(get: GitHubGet, asOf: Date): Promise<Delivery> {
  const settle = async <T>(name: string, work: Promise<T>): Promise<T | null> => {
    try {
      return await work;
    } catch (error) {
      console.warn(`lab: ${name} unavailable: ${error instanceof Error ? error.message : error}`);
      return null;
    }
  };

  const [mergedPrs, agent, timeToMerge, prGate] = await Promise.all([
    settle("PRs merged", countMergedPrs(get)),
    settle("agent-authored share", countAgentCommits(get)),
    settle("time to merge", timeToMergeSince(get, windowStart(asOf, MERGE_WINDOW_DAYS))),
    settle("PR Gate pass rate", prGateRuns(get)),
  ]);

  if ([mergedPrs, agent, timeToMerge, prGate].every((value) => value === null)) {
    return { status: "failed" };
  }
  return {
    status: "fetched",
    asOf: asOf.toISOString(),
    mergedPrs,
    agentCommits: agent,
    timeToMerge,
    prGate,
  };
}

function searchPath(query: string, page: number, perPage: number): string {
  const params = new URLSearchParams({
    q: `repo:${REPO} is:pr is:merged ${query}`.trim(),
    per_page: String(perPage),
    page: String(page),
  });
  return `/search/issues?${params}`;
}

async function countMergedPrs(get: GitHubGet): Promise<number> {
  const page = searchPageSchema.parse(await get(searchPath("", 1, 1)));
  if (page.incomplete_results) throw new Error("search returned incomplete results");
  return page.total_count;
}

// Search returns at most 1,000 results, ten pages of 100.
const MAX_SEARCH_PAGES = 10;

async function timeToMergeSince(get: GitHubGet, since: string) {
  const prs: MergedPr[] = [];
  for (let n = 1; n <= MAX_SEARCH_PAGES; n++) {
    const page = searchPageSchema.parse(await get(searchPath(`merged:>=${since}`, n, 100)));
    if (page.incomplete_results) throw new Error("search returned incomplete results");
    prs.push(...page.items);
    if (prs.length >= page.total_count || page.items.length === 0) {
      return { medianMs: medianTimeToMerge(prs), prs: prs.length, since };
    }
  }
  throw new Error(`more PRs merged since ${since} than search returns`);
}

// Twenty pages is 2,000 commits. Past that, the number goes unavailable rather than count part of master.
const MAX_COMMIT_PAGES = 20;

async function countAgentCommits(get: GitHubGet) {
  const messages: string[] = [];
  for (let n = 1; n <= MAX_COMMIT_PAGES; n++) {
    const page = commitsPageSchema.parse(
      await get(`/repos/${REPO}/commits?sha=master&per_page=100&page=${n}`)
    );
    messages.push(...page.map((item) => item.commit.message));
    if (page.length < 100) return agentCommits(messages);
  }
  throw new Error(`more than ${MAX_COMMIT_PAGES * 100} commits on master`);
}

// The PR Gate workflow, whose one job is "Code Quality & Tests".
async function prGateRuns(get: GitHubGet) {
  const page = workflowRunsPageSchema.parse(
    await get(`/repos/${REPO}/actions/workflows/pr-gate.yml/runs?status=completed&per_page=100`)
  );
  return tallyRuns(page.workflow_runs.map((run) => run.conclusion));
}

// Plain node:https, not fetch: Next caches fetches made while building and reuses them in later builds
// (CLAUDE.md, "No fetch for API reads"), which would show an old build's numbers under a new date.
function githubGet(token: string | undefined): GitHubGet {
  return (pathAndQuery) =>
    new Promise((resolve, reject) => {
      const req = https.get(
        `https://api.github.com${pathAndQuery}`,
        {
          headers: {
            accept: "application/vnd.github+json",
            "user-agent": "stonelasley.com-build", // GitHub refuses requests without one
            "x-github-api-version": "2022-11-28",
            ...(token && { authorization: `Bearer ${token}` }),
          },
          timeout: 15_000,
        },
        (res) => {
          let body = "";
          res.setEncoding("utf8");
          res.on("data", (chunk) => (body += chunk));
          res.on("end", () => {
            if (res.statusCode !== 200) {
              reject(new Error(`${pathAndQuery.split("?")[0]} answered ${res.statusCode}`));
              return;
            }
            try {
              resolve(JSON.parse(body));
            } catch (error) {
              reject(error);
            }
          });
        }
      );
      req.on("timeout", () => req.destroy(new Error(`${pathAndQuery.split("?")[0]} timed out`)));
      req.on("error", reject);
    });
}
