import type { Page } from "@playwright/test";

/** window.dataLayer as plain JSON; gtag's Arguments entries become arrays. */
export function readDataLayer(page: Page): Promise<unknown[]> {
  return page.evaluate(() =>
    JSON.parse(
      JSON.stringify(
        (window.dataLayer ?? []).map((entry) =>
          Object.prototype.toString.call(entry) === "[object Arguments]"
            ? Array.from(entry as ArrayLike<unknown>)
            : entry
        )
      )
    )
  );
}

/** The entries for one event name. */
export async function eventsNamed(page: Page, name: string): Promise<Record<string, unknown>[]> {
  return (await readDataLayer(page)).filter(
    (entry): entry is Record<string, unknown> =>
      typeof entry === "object" &&
      entry !== null &&
      !Array.isArray(entry) &&
      (entry as { event?: unknown }).event === name
  );
}

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}
