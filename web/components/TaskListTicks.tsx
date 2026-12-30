"use client";

import { useEffect, useRef, useState } from "react";

/** Where one Post's ticks live, as the text of each ticked item. */
export const ticksStorageKey = (postId: string) => `ticks:${postId}`;

/** Null when nothing is stored, which leaves the boxes as the Post wrote them. */
function readTicks(key: string): Set<string> | null {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    return Array.isArray(stored) ? new Set(stored.map(String)) : null;
  } catch {
    return null;
  }
}

function writeTicks(key: string, ticks: Set<string>) {
  try {
    localStorage.setItem(key, JSON.stringify([...ticks]));
  } catch {
    // Not persisted; the ticks still show on this page.
  }
}

const itemText = (box: HTMLInputElement) =>
  (box.closest("li")?.textContent ?? "").replace(/\s+/g, " ").trim();

/**
 * Makes a Post's task lists tickable, for shopping from a phone. Ticks stay in this browser, matched by the item's
 * text, so an item whose amount changes in a new version of the plan comes back unticked. The body is server-rendered
 * HTML, so its checkboxes are enabled in place, as RecipeDetails does with amounts.
 */
export function TaskListTicks({ postId }: { postId: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [ticked, setTicked] = useState(0);
  const key = ticksStorageKey(postId);

  const boxes = () =>
    Array.from(
      root.current
        ?.closest("article")
        ?.querySelectorAll<HTMLInputElement>('.prose li input[type="checkbox"]') ?? []
    );

  useEffect(() => {
    const all = boxes();
    const save = () => {
      const on = all.filter((box) => box.checked);
      writeTicks(key, new Set(on.map(itemText)));
      setTicked(on.length);
    };
    const show = () => {
      const ticks = readTicks(key);
      all.forEach((box) => (box.checked = ticks?.has(itemText(box)) ?? box.defaultChecked));
      setTicked(all.filter((box) => box.checked).length);
    };
    // Another tab's ticks.
    const onStorage = (event: StorageEvent) => {
      if (event.key === key || event.key === null) show();
    };
    all.forEach((box) => {
      box.disabled = false;
      box.addEventListener("change", save);
    });
    show();
    window.addEventListener("storage", onStorage);
    return () => {
      all.forEach((box) => box.removeEventListener("change", save));
      window.removeEventListener("storage", onStorage);
    };
  }, [key]);

  const clear = () => {
    boxes().forEach((box) => (box.checked = false));
    writeTicks(key, new Set());
    setTicked(0);
  };

  return (
    <div ref={root} className="no-print mt-6">
      {ticked > 0 && (
        <button
          type="button"
          onClick={clear}
          className="bg-muted hover:bg-accent text-small h-11 rounded-md px-4 font-medium transition-colors active:scale-95"
        >
          Clear {ticked} ticked
        </button>
      )}
    </div>
  );
}
