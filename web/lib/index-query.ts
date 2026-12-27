// The Watches index's last filter query, kept per tab so a Watch's "Back to Watches" returns to it.
// sessionStorage is per tab, so a fresh tab opens the unfiltered list.
export const indexQueryStorageKey = "watches-index-query";

/** The remembered query string without its "?", or "" when there is none or storage throws. */
export function readIndexQuery(): string {
  try {
    return sessionStorage.getItem(indexQueryStorageKey) ?? "";
  } catch {
    return "";
  }
}

export function rememberIndexQuery(query: string) {
  try {
    if (query) sessionStorage.setItem(indexQueryStorageKey, query);
    else sessionStorage.removeItem(indexQueryStorageKey);
  } catch {
    // Not remembered; the back link falls back to the plain index.
  }
}

/** The index URL for a remembered query. */
export function indexHref(path: string, query: string): string {
  return query ? `${path}?${query}` : path;
}
