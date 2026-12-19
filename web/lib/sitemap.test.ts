import { describe, expect, it } from "vitest";
import type { PostSummary } from "./api";
import type { AreaSlug } from "./areas";
import { newestPostDate } from "./sitemap";

function post(slug: string, area: AreaSlug, date: string, draft = false): PostSummary {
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
    draft,
    macros: null,
  };
}

describe("newestPostDate", () => {
  it("is undefined for no Posts", () => {
    expect(newestPostDate([])).toBeUndefined();
    expect(newestPostDate([], "recipes")).toBeUndefined();
  });

  it("is undefined for an area with no Posts", () => {
    expect(newestPostDate([post("a", "recipes", "2026-01-01")], "watches")).toBeUndefined();
  });

  it("ignores Drafts", () => {
    const posts = [post("a", "recipes", "2026-01-01"), post("b", "watches", "2026-05-01", true)];
    expect(newestPostDate(posts)).toEqual(new Date("2026-01-01"));
    expect(newestPostDate(posts, "watches")).toBeUndefined();
  });

  it("picks the newest from unsorted input, per area and overall", () => {
    const posts = [
      post("a", "recipes", "2026-02-01"),
      post("b", "watches", "2026-08-03"),
      post("c", "recipes", "2026-09-20"),
      post("d", "recipes", "2026-03-01"),
    ];
    expect(newestPostDate(posts)).toEqual(new Date("2026-09-20"));
    expect(newestPostDate(posts, "watches")).toEqual(new Date("2026-08-03"));
    expect(newestPostDate(posts, "recipes")).toEqual(new Date("2026-09-20"));
  });
});
