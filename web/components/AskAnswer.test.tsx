// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { trackSearchResultClick } from "@/lib/analytics";
import type { AskResult, SearchResult } from "@/lib/api";
import { AskAnswer } from "./AskAnswer";
import { SearchPalette } from "./SearchPalette";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/analytics", () => ({ trackSearch: vi.fn(), trackSearchResultClick: vi.fn() }));

const answered: AskResult = {
  answer: "Soak them overnight [1], then bake for 20 minutes [2].",
  sources: [
    { number: 1, title: "Overnight oats", url: "/recipes/overnight-oats" },
    { number: 2, title: "Baked oats", url: "/recipes/baked-oats" },
  ],
};

const answer = () => screen.getByTestId("answer");

describe("AskAnswer", () => {
  afterEach(cleanup);

  it("links each [n] to the Post it cites", () => {
    render(<AskAnswer state={{ status: "answered", result: answered }} onNavigate={() => {}} />);

    expect(answer()).toHaveTextContent("Soak them overnight [1], then bake for 20 minutes [2].");
    const first = within(answer()).getByRole("link", { name: "Source 1: Overnight oats" });
    expect(first).toHaveAttribute("href", "/recipes/overnight-oats");
    expect(first).toHaveTextContent("[1]");
    expect(within(answer()).getByRole("link", { name: "Source 2: Baked oats" })).toHaveAttribute(
      "href",
      "/recipes/baked-oats"
    );
  });

  it("shows a refusal as the API's words, with nothing linked", () => {
    render(
      <AskAnswer
        state={{
          status: "answered",
          result: { answer: "I couldn't find that on this site.", sources: [] },
        }}
        onNavigate={() => {}}
      />
    );

    expect(answer()).toHaveTextContent("I couldn't find that on this site.");
    expect(within(answer()).queryByRole("link")).toBeNull();
  });

  it.each([
    [{ status: "loading" } as const, "Finding an answer…"],
    [{ status: "limited" } as const, "That’s a lot of questions at once. Try again in a minute."],
    [{ status: "spent" } as const, "Ask has answered all it can for today. Search still works."],
    [{ status: "failed" } as const, "Ask is unavailable right now."],
  ])("says what's happening when it's %o", (state, text) => {
    render(<AskAnswer state={state} onNavigate={() => {}} />);

    expect(answer()).toHaveTextContent(text);
  });

  it("is a polite live region that's there, empty, before anything is asked", () => {
    render(<AskAnswer state={null} onNavigate={() => {}} />);

    expect(answer()).toHaveAttribute("aria-live", "polite");
    expect(answer()).toBeEmptyDOMElement();
  });
});

describe("Ask in the palette", () => {
  const hit = (id: string, title: string) => ({
    id,
    title,
    slug: id,
    area: "recipes" as const,
    date: "2026-11-01",
    excerpt: [{ text: title, match: false }],
    hero: null,
    watch: null,
  });
  const result: SearchResult = {
    query: "oats",
    area: null,
    results: [hit("baked-oats", "Baked oats"), hit("oat-bars", "Oat bars")],
    counts: { recipes: 2 },
  };
  let ask: (response: Response) => Promise<void>;

  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    vi.useFakeTimers();
    push.mockClear();
    // /api/ask waits for ask(); everything else answers at once.
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url === "/api/ask") {
          return new Promise<Response>((resolve) => {
            ask = (response) => act(async () => resolve(response));
          });
        }
        return Promise.resolve(Response.json(url.startsWith("/api/search") ? result : []));
      })
    );
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function search(query: string) {
    render(<SearchPalette />);
    fireEvent.click(screen.getByRole("link", { name: "Search" }));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: query } });
    await act(() => vi.runAllTimersAsync());
  }

  const key = (k: string) => fireEvent.keyDown(screen.getByRole("combobox"), { key: k });

  it("offers Ask above the results, one ↑ from the top hit, so Enter still opens the hit", async () => {
    await search("how long to soak oats");

    const options = screen.getAllByRole("option");
    expect(options[0]).toHaveTextContent("Ask: how long to soak oats");
    expect(screen.getByRole("option", { selected: true })).toHaveTextContent("Baked oats");

    key("ArrowUp");
    expect(options[0]).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("combobox")).toHaveAttribute("aria-activedescendant", options[0].id);
  });

  it("asks on Enter, says it's working, then shows the answer with its sources first in the list", async () => {
    await search("how long to soak oats");
    key("ArrowUp");
    key("Enter");

    expect(fetch).toHaveBeenCalledWith("/api/ask", expect.objectContaining({ method: "POST" }));
    expect(JSON.parse(vi.mocked(fetch).mock.calls.at(-1)![1]!.body as string)).toEqual({
      question: "how long to soak oats",
    });
    expect(answer()).toHaveTextContent("Finding an answer…");
    expect(screen.queryByRole("option", { name: /^Ask:/ })).toBeNull();

    await ask(Response.json(answered));

    expect(answer()).toHaveTextContent("Soak them overnight [1], then bake for 20 minutes [2].");
    const sources = screen.getByRole("group", { name: "Sources" });
    expect(
      within(sources)
        .getAllByRole("option")
        .map((o) => o.textContent)
    ).toEqual(["[1]Overnight oats", "[2]Baked oats"]);
    expect(screen.getByRole("option", { selected: true })).toHaveTextContent("Overnight oats");

    key("Enter");
    expect(push).toHaveBeenCalledWith("/recipes/overnight-oats");
  });

  it("counts a result's position among the results, not after the answer's sources", async () => {
    await search("how long to soak oats");
    key("ArrowUp");
    key("Enter");
    await ask(Response.json(answered));

    const recipes = screen.getByRole("group", { name: "Recipes" });
    fireEvent.click(within(recipes).getAllByRole("option")[1]);

    expect(trackSearchResultClick).toHaveBeenCalledWith(
      expect.objectContaining({ slug: "oat-bars", position: 2 })
    );
  });

  it("says when there have been too many questions, and offers Ask again", async () => {
    await search("how long to soak oats");
    fireEvent.click(screen.getByRole("option", { name: /^Ask:/ }));

    await ask(new Response("{}", { status: 429 }));

    expect(answer()).toHaveTextContent("That’s a lot of questions at once.");
    expect(screen.getByRole("option", { name: /^Ask:/ })).toBeInTheDocument();
  });

  it("isn't offered for a query longer than a question may be", async () => {
    await search("oats ".repeat(61));

    expect(screen.queryByRole("option", { name: /^Ask:/ })).toBeNull();
  });
});
