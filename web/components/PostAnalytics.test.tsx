// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PostRef } from "@/lib/analytics";
import { PostAnalytics } from "./PostAnalytics";

// A controllable IntersectionObserver: trigger(el) reports el as intersecting.
const observers: FakeObserver[] = [];
class FakeObserver {
  targets = new Set<Element>();
  constructor(private callback: IntersectionObserverCallback) {
    observers.push(this);
  }
  observe(el: Element) {
    this.targets.add(el);
  }
  unobserve(el: Element) {
    this.targets.delete(el);
  }
  disconnect() {
    this.targets.clear();
  }
  trigger(el: Element) {
    if (!this.targets.has(el)) return;
    this.callback(
      [{ target: el, isIntersecting: true } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver
    );
  }
}
const trigger = (el: Element) => act(() => observers.forEach((o) => o.trigger(el)));

const post: PostRef = {
  area: "recipes",
  slug: "oats",
  tags: ["a"],
  title: "Oats",
  audience: "public",
};
const sentinel = (container: HTMLElement, percent: number) =>
  container.querySelector(`[data-read-percent="${percent}"]`)!;
const events = (name: string) =>
  (window.dataLayer as { event?: string }[]).filter((e) => e.event === name);

beforeEach(() => {
  window.dataLayer = [];
  observers.length = 0;
  vi.stubGlobal("IntersectionObserver", FakeObserver);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PostAnalytics", () => {
  it("pushes post_view once on mount", () => {
    render(<PostAnalytics post={{ ...post, audience: "private" }} />);
    expect(events("post_view")).toEqual([
      expect.objectContaining({ slug: "oats", audience: "private" }),
    ]);
  });

  it("fires each threshold once", () => {
    const { container } = render(<PostAnalytics post={post} />);
    trigger(sentinel(container, 25));
    trigger(sentinel(container, 25));
    expect(events("post_read_progress")).toEqual([expect.objectContaining({ percent: 25 })]);
  });

  it("a jump past lower thresholds fires them first, in order", () => {
    const { container } = render(<PostAnalytics post={post} />);
    trigger(sentinel(container, 100));
    expect(events("post_read_progress").map((e) => (e as { percent?: number }).percent)).toEqual([
      25, 50, 75, 100,
    ]);
    trigger(sentinel(container, 50));
    expect(events("post_read_progress")).toHaveLength(4);
    expect(events("post_read")).toHaveLength(1);
  });

  it("100% also pushes post_read", () => {
    const { container } = render(<PostAnalytics post={post} />);
    trigger(sentinel(container, 100));
    expect(events("post_read_progress").at(-1)).toEqual(expect.objectContaining({ percent: 100 }));
    expect(events("post_read")).toEqual([expect.objectContaining({ slug: "oats" })]);
  });

  it("resets on slug change", () => {
    const { container, rerender } = render(<PostAnalytics key="oats" post={post} />);
    trigger(sentinel(container, 25));
    rerender(<PostAnalytics key="bread" post={{ ...post, slug: "bread" }} />);
    trigger(sentinel(container, 25));

    expect(events("post_view").map((e) => (e as { slug?: string }).slug)).toEqual([
      "oats",
      "bread",
    ]);
    expect(events("post_read_progress").map((e) => (e as { slug?: string }).slug)).toEqual([
      "oats",
      "bread",
    ]);
  });
});
