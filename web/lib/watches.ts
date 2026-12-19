import type { PostSummary } from "./api";

// A Make Post is a Watch with a make and no Reference; everything else in Watches is a Reference Post.

type WatchSummary = NonNullable<PostSummary["watch"]>;

export interface WatchFilters {
  make: string;
  model: string;
  decade: string;
}

/** What a Watch is labelled by: "Seiko" for a Make Post, "Seiko · 6105" for a Reference. */
export function watchLabel(watch: { make: string; reference: string | null }): string {
  return watch.reference ? `${watch.make} · ${watch.reference}` : watch.make;
}

/** Whether a Watch passes the index filters. A Make Post has no model or decade, so either filter drops it. */
export function matchesWatchFilters(
  watch: WatchSummary | null,
  { make, model, decade }: WatchFilters
): boolean {
  return (
    watch !== null &&
    (!make || watch.make === make) &&
    (!model || watch.modelName === model) &&
    (!decade || watch.decades.includes(Number(decade)))
  );
}

/** Keeps a value the URL brought listed, so its select still shows it, even when no Watch has it. */
function withSelected<T>(options: T[], selected: T | undefined, sort: (a: T, b: T) => number): T[] {
  if (selected === undefined || options.includes(selected)) return options;
  return [...options, selected].sort(sort);
}

/** Model names among Watches matching the make and decade, sorted; the chosen model stays listed. */
export function modelOptions(posts: PostSummary[], filters: WatchFilters): string[] {
  const names = new Set<string>();
  for (const { watch } of posts) {
    if (watch?.modelName && matchesWatchFilters(watch, { ...filters, model: "" })) {
      names.add(watch.modelName);
    }
  }
  return withSelected([...names].sort(), filters.model || undefined, (a, b) => a.localeCompare(b));
}

/** Decades among Watches matching the make and model, ascending; the chosen decade stays listed. */
export function decadeOptions(posts: PostSummary[], filters: WatchFilters): number[] {
  const decades = new Set<number>();
  for (const { watch } of posts) {
    if (watch && matchesWatchFilters(watch, { ...filters, decade: "" })) {
      watch.decades.forEach((d) => decades.add(d));
    }
  }
  return withSelected(
    [...decades].sort((a, b) => a - b),
    filters.decade ? Number(filters.decade) : undefined,
    (a, b) => a - b
  );
}

/** Makes to offer: always all of them, plus a make the URL brought that no Watch has. */
export function makeOptions(makes: string[], selected: string): string[] {
  return withSelected(makes, selected || undefined, (a, b) => a.localeCompare(b));
}

/** Whether any filter is set. */
export function hasWatchFilters({ make, model, decade }: WatchFilters): boolean {
  return Boolean(make || model || decade);
}

/** The filters left after the make changes: a model or decade with no Watch under the new make is dropped. */
export function filtersAfterMake(posts: PostSummary[], filters: WatchFilters): WatchFilters {
  const { make } = filters;
  if (!make) return filters;
  const model =
    filters.model &&
    posts.some(({ watch }) =>
      matchesWatchFilters(watch, { make, model: filters.model, decade: "" })
    )
      ? filters.model
      : "";
  const decade =
    filters.decade &&
    posts.some(({ watch }) => matchesWatchFilters(watch, { make, model, decade: filters.decade }))
      ? filters.decade
      : "";
  return { make, model, decade };
}

/** The make's Reference Posts other than the one being read, newest first. */
export function moreFromMake(
  posts: PostSummary[],
  current: { slug: string; make: string }
): PostSummary[] {
  return posts
    .filter(
      ({ slug, watch }) =>
        slug !== current.slug && watch?.make === current.make && watch.reference !== null
    )
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** The make's Make Post, if it has one. */
export function makePostFor(posts: PostSummary[], make: string): PostSummary | undefined {
  return posts.find(({ watch }) => watch?.make === make && watch.reference === null);
}
