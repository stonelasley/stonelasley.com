import type { PostSummary } from "./api";

// A Make Post is a Watch with a make and no Reference; a Concept is an imagined watch with an
// invented Reference (ADR 0009); everything else in Watches is a Reference Post.

type WatchSummary = NonNullable<PostSummary["watch"]>;

/** Real watches (Make Posts included) or Concepts; empty for both. */
export type WatchKind = "" | "real" | "concept";

export interface WatchFilters {
  kind: WatchKind;
  make: string;
  model: string;
  decade: string;
}

/** What a Watch is labelled by: "Seiko" for a Make Post, "Seiko · 6105" for a Reference, "Seiko · 6105BZ · Concept" for a Concept. */
export function watchLabel(watch: {
  make: string;
  reference: string | null;
  concept: boolean;
}): string {
  return [watch.make, watch.reference, watch.concept && "Concept"].filter(Boolean).join(" · ");
}

/** Whether a Watch passes the index filters. A Make Post has no model or decade, and a Concept no decade. */
export function matchesWatchFilters(
  watch: WatchSummary | null,
  { kind, make, model, decade }: WatchFilters
): boolean {
  return (
    watch !== null &&
    (!kind || watch.concept === (kind === "concept")) &&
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

/** The kind a URL's `kind` names; anything unknown means both. */
export function parseKind(value: string | null): WatchKind {
  return value === "real" || value === "concept" ? value : "";
}

/** Kinds among Watches matching the other filters; the chosen kind stays listed. */
export function kindOptions(posts: PostSummary[], filters: WatchFilters): WatchKind[] {
  return (["real", "concept"] as const).filter(
    (kind) =>
      kind === filters.kind ||
      posts.some(({ watch }) => matchesWatchFilters(watch, { ...filters, kind }))
  );
}

/** Model names among Watches matching the other filters, sorted; the chosen model stays listed. */
export function modelOptions(posts: PostSummary[], filters: WatchFilters): string[] {
  const names = new Set<string>();
  for (const { watch } of posts) {
    if (watch?.modelName && matchesWatchFilters(watch, { ...filters, model: "" })) {
      names.add(watch.modelName);
    }
  }
  return withSelected([...names].sort(), filters.model || undefined, (a, b) => a.localeCompare(b));
}

/** Decades among Watches matching the other filters, ascending; the chosen decade stays listed. */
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
export function hasWatchFilters({ kind, make, model, decade }: WatchFilters): boolean {
  return Boolean(kind || make || model || decade);
}

/** The filters left after the make changes: a kind, model or decade with no Watch under the new make is dropped. */
export function filtersAfterMake(posts: PostSummary[], filters: WatchFilters): WatchFilters {
  const { make } = filters;
  if (!make) return filters;
  const kind = posts.some(({ watch }) =>
    matchesWatchFilters(watch, { kind: filters.kind, make, model: "", decade: "" })
  )
    ? filters.kind
    : "";
  const model =
    filters.model &&
    posts.some(({ watch }) =>
      matchesWatchFilters(watch, { kind, make, model: filters.model, decade: "" })
    )
      ? filters.model
      : "";
  const decade =
    filters.decade &&
    posts.some(({ watch }) =>
      matchesWatchFilters(watch, { kind, make, model, decade: filters.decade })
    )
      ? filters.decade
      : "";
  return { kind, make, model, decade };
}

function othersFromMake(
  posts: PostSummary[],
  current: { slug: string; make: string },
  concept: boolean
): PostSummary[] {
  return posts
    .filter(
      ({ slug, watch }) =>
        slug !== current.slug &&
        watch?.make === current.make &&
        watch.reference !== null &&
        watch.concept === concept
    )
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** The make's Reference Posts other than the one being read, newest first. Never its Concepts. */
export function moreFromMake(
  posts: PostSummary[],
  current: { slug: string; make: string }
): PostSummary[] {
  return othersFromMake(posts, current, false);
}

/** The make's Concepts other than the one being read, newest first. */
export function conceptsFromMake(
  posts: PostSummary[],
  current: { slug: string; make: string }
): PostSummary[] {
  return othersFromMake(posts, current, true);
}

/** The Reference Post a Concept is based on, by its reference or one of its variants, if the site has one. */
export function basedOnPost(
  posts: PostSummary[],
  { make, basedOn }: { make: string; basedOn: string | null }
): PostSummary | undefined {
  if (!basedOn) return undefined;
  const same = (reference: string | null) => reference?.toLowerCase() === basedOn.toLowerCase();
  const real = posts.filter(({ watch }) => watch?.make === make && !watch.concept);
  return (
    real.find(({ watch }) => same(watch!.reference)) ??
    real.find(({ watch }) => watch!.variants.some(same))
  );
}

/** The make's Make Post, if it has one. */
export function makePostFor(posts: PostSummary[], make: string): PostSummary | undefined {
  return posts.find(({ watch }) => watch?.make === make && watch.reference === null);
}
