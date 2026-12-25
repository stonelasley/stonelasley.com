// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SearchResult } from "@/lib/api";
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

describe("SearchPalette", () => {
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
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getAllByRole("option")[0]).toHaveTextContent("Code Mode in Claude Code");
  });
});
