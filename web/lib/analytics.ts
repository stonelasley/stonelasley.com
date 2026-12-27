import { toConsentState, type ConsentChoice } from "./consent";

// The dataLayer event contract. This is the only code that writes to window.dataLayer; the GTM container
// is built against these names and parameters (docs/gtm.md), so change them together.

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

/** gtag's own shape: GTM only honours consent commands pushed as an Arguments object, not an array. */
export function gtag(..._args: unknown[]): void;
export function gtag() {
  // eslint-disable-next-line prefer-rest-params -- GTM needs the Arguments object itself
  (window.dataLayer ??= []).push(arguments);
}

export function updateConsent(choice: ConsentChoice) {
  gtag("consent", "update", toConsentState(choice));
}

// Without the boot script there's no dataLayer, and events go nowhere (local dev, no GTM configured).
function push(entry: Record<string, unknown>) {
  window.dataLayer?.push(entry);
}

export type PostRef = {
  area: string;
  slug: string;
  tags: string[];
  title: string;
  audience: "public" | "private";
};

export function trackPostView({ area, slug, tags, title, audience }: PostRef) {
  push({ event: "post_view", area, slug, tags: tags.join(","), post_title: title, audience });
}

export function trackReadProgress({ area, slug, audience }: PostRef, percent: 25 | 50 | 75 | 100) {
  push({ event: "post_read_progress", area, slug, percent, audience });
}

export function trackPostRead({ area, slug, tags, audience }: PostRef) {
  push({ event: "post_read", area, slug, tags: tags.join(","), audience });
}

export function trackOutboundClick(link: {
  url: string;
  domain: string;
  text: string;
  location: string;
}) {
  push({
    event: "outbound_click",
    link_url: link.url,
    link_domain: link.domain,
    link_text: link.text,
    location: link.location,
  });
}

export function trackSearch({
  term,
  area,
  resultCount,
}: {
  term: string;
  area: string | null;
  resultCount: number;
}) {
  const area_filter = area ?? "all";
  push({ event: "search", search_term: term, area_filter, result_count: resultCount });
  if (resultCount === 0) push({ event: "search_no_results", search_term: term, area_filter });
}

export function trackSearchResultClick(hit: {
  term: string;
  area: string;
  slug: string;
  position: number;
}) {
  push({
    event: "search_result_click",
    search_term: hit.term,
    area: hit.area,
    slug: hit.slug,
    position: hit.position,
  });
}

export function trackRecipePrint({ slug, title }: { slug: string; title: string }) {
  push({ event: "recipe_print", slug, post_title: title });
}

export function trackWatchFilter(filter: {
  type: "kind" | "make" | "model" | "decade";
  value: string;
  resultCount: number;
}) {
  push({
    event: "watch_filter",
    filter_type: filter.type,
    filter_value: filter.value,
    result_count: filter.resultCount,
  });
}

/** Also updates user_theme, the user property the boot script first sets. */
export function trackThemeChange(theme: "light" | "dark" | "system") {
  push({ event: "theme_change", theme });
  push({ user_theme: theme });
}

/** The result only: nothing about which Client unlocked. */
export function trackAccessUnlock(result: "success" | "failure") {
  push({ event: "access_unlock", result });
}
