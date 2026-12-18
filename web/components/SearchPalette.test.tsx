// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AskResult, SearchResult } from "@/lib/api";
import type { AreaSlug } from "@/lib/areas";
import { SearchPalette } from "./SearchPalette";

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
