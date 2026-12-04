// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { allowChoice, toConsentState } from "./consent";
import {
  gtag,
  trackAccessUnlock,
  trackOutboundClick,
  trackPostRead,
  trackPostView,
  trackReadProgress,
  trackRecipePrint,
  trackSearch,
  trackSearchResultClick,
  trackThemeChange,
  trackWatchFilter,
  updateConsent,
  type PostRef,
} from "./analytics";

const post: PostRef = {
  area: "recipes",
  slug: "x",
  tags: ["a", "b"],
  title: "X",
  audience: "private",
};

const layer = () => window.dataLayer as unknown[];

beforeEach(() => {
  window.dataLayer = [];
});

describe("gtag", () => {
  it("pushes an Arguments object, which GTM requires for consent commands", () => {
    gtag("consent", "update", {});
    expect(Object.prototype.toString.call(layer()[0])).toBe("[object Arguments]");
  });

  it("creates the dataLayer when missing", () => {
    delete window.dataLayer;
    gtag("js");
    expect(window.dataLayer).toHaveLength(1);
  });

  it("updateConsent sends the mapped state", () => {
    updateConsent(allowChoice);
    expect(Array.from(layer()[0] as ArrayLike<unknown>)).toEqual([
      "consent",
      "update",
      toConsentState(allowChoice),
    ]);
  });
});

describe("events", () => {
  it("post_view", () => {
    trackPostView(post);
    expect(layer()).toEqual([
      {
        event: "post_view",
        area: "recipes",
        slug: "x",
        tags: "a,b",
        post_title: "X",
        audience: "private",
      },
    ]);
  });

  it("post_read_progress", () => {
    trackReadProgress(post, 50);
    expect(layer()).toEqual([
      { event: "post_read_progress", area: "recipes", slug: "x", percent: 50, audience: "private" },
    ]);
  });

  it("post_read", () => {
    trackPostRead(post);
    expect(layer()).toEqual([
      { event: "post_read", area: "recipes", slug: "x", tags: "a,b", audience: "private" },
    ]);
  });

  it("outbound_click", () => {
    trackOutboundClick({
      url: "https://github.com/x",
      domain: "github.com",
      text: "GitHub",
      location: "social_nav",
    });
    expect(layer()).toEqual([
      {
        event: "outbound_click",
        link_url: "https://github.com/x",
        link_domain: "github.com",
        link_text: "GitHub",
        location: "social_nav",
      },
    ]);
  });

  it("search with results pushes search only", () => {
    trackSearch({ term: "bread", area: "recipes", resultCount: 3 });
    expect(layer()).toEqual([
      { event: "search", search_term: "bread", area_filter: "recipes", result_count: 3 },
    ]);
  });

  it("search with zero results also pushes search_no_results", () => {
    trackSearch({ term: "zzz", area: null, resultCount: 0 });
    expect(layer()).toEqual([
      { event: "search", search_term: "zzz", area_filter: "all", result_count: 0 },
      { event: "search_no_results", search_term: "zzz", area_filter: "all" },
    ]);
  });

  it("search_result_click", () => {
    trackSearchResultClick({ term: "bread", area: "recipes", slug: "x", position: 1 });
    expect(layer()).toEqual([
      {
        event: "search_result_click",
        search_term: "bread",
        area: "recipes",
        slug: "x",
        position: 1,
      },
    ]);
  });

  it("recipe_print", () => {
    trackRecipePrint({ slug: "x", title: "X" });
    expect(layer()).toEqual([{ event: "recipe_print", slug: "x", post_title: "X" }]);
  });

  it("watch_filter", () => {
    trackWatchFilter({ type: "make", value: "Rolex", resultCount: 2 });
    expect(layer()).toEqual([
      { event: "watch_filter", filter_type: "make", filter_value: "Rolex", result_count: 2 },
    ]);
  });

  it("theme change sets the user property", () => {
    trackThemeChange("dark");
    expect(layer()).toEqual([{ event: "theme_change", theme: "dark" }, { user_theme: "dark" }]);
  });

  it("access_unlock carries the result only", () => {
    trackAccessUnlock("success");
    expect(layer()).toEqual([{ event: "access_unlock", result: "success" }]);
  });

  it("track functions are no-ops without a dataLayer", () => {
    delete window.dataLayer;
    trackRecipePrint({ slug: "x", title: "X" });
    expect(window.dataLayer).toBeUndefined();
  });
});
