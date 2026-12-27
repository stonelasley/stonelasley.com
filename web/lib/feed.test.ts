import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./api", () => ({ getAllPosts: vi.fn() }));

import { getAllPosts } from "./api";
import { buildFeed } from "./feed";

const post = {
  title: "Fixture post",
  slug: "fixture-post",
  area: "ai-development",
  excerpt: "A fixture.",
  tags: ["testing"],
  date: "2026-01-01",
  draft: false,
};

describe("buildFeed self links", () => {
  beforeEach(() => vi.mocked(getAllPosts).mockReset());

  for (const [name, posts] of [
    ["with a Post", [post]],
    ["empty", []],
  ] as const) {
    it(`declares the RSS atom self link and JSON feed_url (${name})`, async () => {
      vi.mocked(getAllPosts).mockResolvedValue(posts as never);
      const feed = await buildFeed();
      const rss = feed.rss2();

      expect(rss).toMatch(/<atom:link[^>]*href="https:\/\/stonelasley\.com\/feed\.xml"/);
      expect(rss).toMatch(/<atom:link[^>]*rel="self"/);
      expect(rss).toMatch(/<atom:link[^>]*type="application\/rss\+xml"/);
      expect(JSON.parse(feed.json1()).feed_url).toBe("https://stonelasley.com/feed.json");
    });
  }
});
