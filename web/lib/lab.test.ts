import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildLabSnapshot, fetchDelivery, readAdrs, readLabSnapshot, type GitHubGet } from "./lab";

const asOf = new Date("2026-12-18T12:00:00Z");
const adrDir = path.resolve(__dirname, "../../docs/adr");

const commit = (message: string) => ({ sha: "abc", commit: { message } });
const tagged = commit("feat: x\n\nClaude-Session: https://claude.ai/code/session_01");
const plain = commit("feat: y");
const merged = (created: string, mergedAt: string) => ({
  created_at: created,
  pull_request: { merged_at: mergedAt },
});

/** Answers like GitHub: one handler per endpoint, by pathname, with the query parsed. */
function fakeGitHub(
  handlers: Partial<Record<"search" | "commits" | "runs", (query: URLSearchParams) => unknown>>
) {
  const calls: string[] = [];
  const get: GitHubGet = async (pathAndQuery) => {
    calls.push(pathAndQuery);
    const url = new URL(pathAndQuery, "https://api.github.com");
    const handler =
      url.pathname === "/search/issues"
        ? handlers.search
        : url.pathname === "/repos/stonelasley/stonelasley.com/commits"
          ? handlers.commits
          : url.pathname === "/repos/stonelasley/stonelasley.com/actions/workflows/pr-gate.yml/runs"
            ? handlers.runs
            : undefined;
    if (!handler) throw new Error(`${url.pathname} answered 404`);
    return handler(url.searchParams);
  };
  return { get, calls };
}

const github = {
  search: (query: URLSearchParams) =>
    query.get("q")!.includes("merged:>=2026-09-19")
      ? {
          total_count: 3,
          incomplete_results: false,
          items: [
            merged("2026-12-01T00:00:00Z", "2026-12-01T00:30:00Z"),
            merged("2026-12-02T00:00:00Z", "2026-12-02T02:00:00Z"),
            merged("2026-12-03T00:00:00Z", "2026-12-03T01:00:00Z"),
          ],
        }
      : { total_count: 66, incomplete_results: false, items: [] },
  commits: (query: URLSearchParams) =>
    // 100 commits on the first page, 5 on the second: 73 tagged in all.
    query.get("page") === "1"
      ? [...Array(70).fill(tagged), ...Array(30).fill(plain)]
      : [tagged, tagged, tagged, plain, plain],
  runs: () => ({
    workflow_runs: [
      ...Array(80).fill({ conclusion: "success" }),
      ...Array(15).fill({ conclusion: "failure" }),
      ...Array(5).fill({ conclusion: "cancelled" }),
    ],
  }),
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("fetchDelivery", () => {
  it("computes all four numbers in a handful of requests", async () => {
    const { get, calls } = fakeGitHub(github);

    expect(await fetchDelivery(get, asOf)).toEqual({
      status: "fetched",
      asOf: "2026-12-18T12:00:00.000Z",
      mergedPrs: 66,
      agentCommits: { tagged: 73, total: 105 },
      timeToMerge: { medianMs: 3_600_000, prs: 3, since: "2026-09-19" },
      prGate: { passed: 80, failed: 15, other: 5 },
    });
    // Unauthenticated callers get 60 an hour.
    expect(calls).toHaveLength(5);
  });

  it("asks search for merged PRs in this repo only", async () => {
    const { get, calls } = fakeGitHub(github);
    await fetchDelivery(get, asOf);

    const queries = calls
      .filter((call) => call.startsWith("/search/issues"))
      .map((call) => new URL(call, "https://api.github.com").searchParams.get("q"));
    expect(queries).toEqual(
      expect.arrayContaining([
        "repo:stonelasley/stonelasley.com is:pr is:merged",
        "repo:stonelasley/stonelasley.com is:pr is:merged merged:>=2026-09-19",
      ])
    );
  });

  it("pages through search until it has every PR in the window", async () => {
    const { get } = fakeGitHub({
      ...github,
      search: (query) =>
        query.get("q")!.includes("merged:>=")
          ? {
              total_count: 101,
              incomplete_results: false,
              items: Array(query.get("page") === "1" ? 100 : 1).fill(
                merged("2026-12-01T00:00:00Z", "2026-12-01T00:20:00Z")
              ),
            }
          : { total_count: 66, incomplete_results: false, items: [] },
    });

    const delivery = await fetchDelivery(get, asOf);
    expect(delivery.status === "fetched" && delivery.timeToMerge?.prs).toBe(101);
  });

  it("blanks only the number whose request failed", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { get } = fakeGitHub({ ...github, runs: undefined });

    const delivery = await fetchDelivery(get, asOf);
    expect(delivery).toMatchObject({ status: "fetched", mergedPrs: 66, prGate: null });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("PR Gate pass rate unavailable: /repos/")
    );
  });

  it("won't count from incomplete search results", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { get } = fakeGitHub({
      ...github,
      search: () => ({ total_count: 60, incomplete_results: true, items: [] }),
    });

    expect(await fetchDelivery(get, asOf)).toMatchObject({ mergedPrs: null, timeToMerge: null });
  });

  it("won't count part of master", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { get } = fakeGitHub({ ...github, commits: () => Array(100).fill(tagged) });

    expect(await fetchDelivery(get, asOf)).toMatchObject({ agentCommits: null });
  });

  it("is failed when GitHub answers nothing", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { get } = fakeGitHub({});

    expect(await fetchDelivery(get, asOf)).toEqual({ status: "failed" });
  });

  it("is failed when the answers aren't what GitHub sends", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { get } = fakeGitHub({ search: () => ({}), commits: () => ({}), runs: () => [] });

    expect(await fetchDelivery(get, asOf)).toEqual({ status: "failed" });
  });
});

describe("readAdrs", () => {
  it("reads every ADR in docs/adr, each with a status and a date, in order", () => {
    const files = fs.readdirSync(adrDir).filter((file) => /^\d{4}-.+\.md$/.test(file));
    const adrs = readAdrs(adrDir);

    expect(adrs.map((adr) => adr.file)).toEqual(files.sort());
    expect(adrs.length).toBeGreaterThan(0);
  });
});

describe("buildLabSnapshot", () => {
  it("doesn't ask GitHub when told not to", async () => {
    const snapshot = await buildLabSnapshot({ adrDir, fetchNumbers: false });
    expect(snapshot.delivery).toEqual({ status: "skipped" });
    expect(snapshot.adrs[0].number).toBe(1);
  });
});

describe("readLabSnapshot", () => {
  it("parses what next.config.ts inlined", async () => {
    const snapshot = await buildLabSnapshot({ adrDir, fetchNumbers: false });
    vi.stubEnv("LAB_SNAPSHOT", JSON.stringify(snapshot));
    expect(readLabSnapshot()).toEqual(snapshot);
  });

  it("fails loudly without one", () => {
    vi.stubEnv("LAB_SNAPSHOT", "");
    expect(() => readLabSnapshot()).toThrow("LAB_SNAPSHOT is not set");
  });
});
