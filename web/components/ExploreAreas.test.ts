import { describe, expect, it } from "vitest";
import type { PostSummary } from "@/lib/api";
import { exploreBlocks } from "./ExploreAreas";

function post(slug: string, area: PostSummary["area"], date: string): PostSummary {
  return {
    id: slug,
    title: slug,
    slug,
    area,
    date,
    tags: [],
    excerpt: "",
    hero: null,
    watch: null,
    draft: false,
    macros: null,
  };
}

describe("exploreBlocks", () => {
  it("orders the areas AI Development, Watches, Recipes, Training", () => {
    const posts = [
      post("t", "training", "2026-01-01"),
      post("r", "recipes", "2026-01-01"),
      post("w", "watches", "2026-01-01"),
      post("a", "ai-development", "2026-01-01"),
    ];

    expect(exploreBlocks(posts).map((b) => b.area.slug)).toEqual([
      "ai-development",
      "watches",
      "recipes",
      "training",
    ]);
  });

  it("drops an area with no Posts", () => {
    const blocks = exploreBlocks([post("w", "watches", "2026-01-01")]);

    expect(blocks.map((b) => b.area.slug)).toEqual(["watches"]);
  });

  it("keeps each area's newest three Posts, newest first", () => {
    const posts = [
      post("old", "recipes", "2026-01-01"),
      post("newest", "recipes", "2026-04-01"),
      post("mid", "recipes", "2026-03-01"),
      post("next", "recipes", "2026-02-01"),
    ];

    expect(exploreBlocks(posts)[0].posts.map((p) => p.slug)).toEqual(["newest", "mid", "next"]);
  });
});
