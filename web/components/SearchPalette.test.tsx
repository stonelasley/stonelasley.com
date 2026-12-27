// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AskResult, PostSummary, SearchResult } from "@/lib/api";
import type { AreaSlug } from "@/lib/areas";
import { DEBOUNCE_MS, SearchPalette, SLOW_SEARCH_MS } from "./SearchPalette";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const hit = (id: string, area: AreaSlug, title: string) => ({
  id,
  title,
  slug: id,
  area,
  date: "2026-11-01",
  excerpt: [{ text: title, match: false }],
  hero: null,
  watch: null,
});

// The API's order: the best match is an AI & Development Post, then Watches that only share a word.
const result: SearchResult = {
  query: "code mode",
  area: null,
  results: [
    hit("ai-1", "ai-development", "Code Mode in Claude Code"),
    hit("watch-1", "watches", "Casio Data Bank"),
    hit("ai-2", "ai-development", "Skills over MCP"),
    hit("watch-2", "watches", "Rolex Datejust"),
  ],
  counts: { "ai-development": 2, watches: 2 },
};

beforeEach(() => {
  // jsdom has no layout, so no scrollIntoView; the palette calls it to keep the active row visible.
  Element.prototype.scrollIntoView = vi.fn();
  vi.useFakeTimers();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      Response.json(url.startsWith("/api/search") ? result : [], { status: 200 })
    )
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const latestPost: PostSummary = {
  id: "latest-1",
  title: "Testing at the seams",
  slug: "testing-at-the-seams",
  area: "ai-development",
  date: "2026-11-01",
  excerpt: "",
  tags: [],
  hero: null,
  watch: null,
  draft: false,
  macros: null,
};

// Answers every fetch except the one whose URL starts with `held`, which waits for release().
function holdFetch(held: string) {
  let release: (body: unknown) => void = () => {};
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      url.startsWith(held)
        ? new Promise<Response>((resolve) => {
            release = (body) => resolve(Response.json(body, { status: 200 }));
          })
        : Promise.resolve(Response.json(url.startsWith("/api/search") ? result : [latestPost]))
    )
  );
  return (body: unknown) => act(async () => release(body));
}

function openPalette() {
  render(<SearchPalette />);
  fireEvent.click(screen.getByRole("link", { name: "Search" }));
}

const type = (value: string) =>
  fireEvent.change(screen.getByRole("combobox"), { target: { value } });

describe("SearchPalette", () => {
  it("says Loading… in place of the Latest list until it arrives", async () => {
    const release = holdFetch("/api/latest");
    openPalette();

    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    expect(screen.queryByRole("option")).toBeNull();

    await release([latestPost]);

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(screen.getByRole("option")).toHaveTextContent("Testing at the seams");
  });

  it("says Searching… while a query is pending, and the results replace it", async () => {
    const release = holdFetch("/api/search");
    openPalette();
    await act(() => vi.runAllTimersAsync());

    type("code mode");
    await act(() => vi.runAllTimersAsync());
    expect(screen.getByRole("status")).toHaveTextContent("Searching…");

    await release(result);

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(screen.getAllByRole("option")[0]).toHaveTextContent("Code Mode in Claude Code");
  });

  it("announces the wait politely, once rather than on every keystroke", async () => {
    holdFetch("/api/search");
    openPalette();
    await act(() => vi.runAllTimersAsync());
    type("co");
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent("Searching…");

    const changes: MutationRecord[] = [];
    const observer = new MutationObserver((records) => changes.push(...records));
    observer.observe(status, { childList: true, characterData: true, subtree: true });
    type("cod");
    type("code");
    await act(() => vi.advanceTimersByTimeAsync(DEBOUNCE_MS));
    changes.push(...observer.takeRecords());
    observer.disconnect();

    expect(changes).toEqual([]);
    expect(screen.getByRole("status")).toBe(status);
  });

  it("puts the area of the best match first, so the top hit is the first option", async () => {
    render(<SearchPalette />);
    fireEvent.click(screen.getByRole("link", { name: "Search" }));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "code mode" } });
    await act(() => vi.runAllTimersAsync());

    const groups = screen.getAllByRole("group").map((g) => g.getAttribute("aria-label"));
    expect(groups).toEqual(["AI & Development", "Watches", "More"]);
    expect(screen.getAllByRole("option")[0]).toHaveTextContent("Code Mode in Claude Code");
  });

  it("says it's searching while a response is out, and explains a slow one", async () => {
    let answer: (response: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url.startsWith("/api/search")
          ? new Promise<Response>((resolve) => (answer = resolve))
          : Promise.resolve(Response.json([]))
      )
    );
    render(<SearchPalette />);
    fireEvent.click(screen.getByRole("link", { name: "Search" }));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "patek" } });
    await act(() => vi.advanceTimersByTimeAsync(DEBOUNCE_MS));

    expect(screen.getByRole("status")).toHaveTextContent("Searching…");
    await act(() => vi.advanceTimersByTimeAsync(SLOW_SEARCH_MS));
    expect(screen.getByRole("status")).toHaveTextContent(/waking up/i);

    await act(async () => answer(Response.json(result)));
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(screen.getAllByRole("option")[0]).toHaveTextContent("Code Mode in Claude Code");
  });

  it("brings Ask's answer into view, since it sits above the hits that Ask is chosen below", async () => {
    const answer: AskResult = {
      question: "code mode",
      answered: true,
      answer: "Code Mode has the model write code that calls tools [1].",
      sources: [
        {
          number: 1,
          id: "ai-1",
          title: "Code Mode in Claude Code",
          slug: "ai-1",
          area: "ai-development",
        },
      ],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        Response.json(url.startsWith("/api/search") ? result : url === "/api/ask" ? answer : [], {
          status: 200,
        })
      )
    );
    render(<SearchPalette />);
    fireEvent.click(screen.getByRole("link", { name: "Search" }));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "code mode" } });
    await act(() => vi.runAllTimersAsync());

    fireEvent.click(screen.getByRole("option", { name: /^Ask/ }));
    await act(() => vi.runAllTimersAsync());

    expect(screen.getByRole("status", { name: "Answer" })).toHaveTextContent(answer.answer!);
    expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts).toContain(
      screen.getByRole("status", { name: "Answer" }).parentElement
    );
  });
});
