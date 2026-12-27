"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { trackWatchFilter } from "@/lib/analytics";
import type { PostSummary, WatchFacets } from "@/lib/api";
import { rememberIndexQuery } from "@/lib/index-query";
import {
  decadeOptions,
  filtersAfterMake,
  hasWatchFilters,
  kindOptions,
  makeOptions,
  matchesWatchFilters,
  modelOptions,
  parseKind,
} from "@/lib/watches";
import { PostList } from "./PostList";

interface WatchIndexProps {
  posts: PostSummary[];
  facets: WatchFacets;
}

const selectClass =
  "border-border bg-background rounded-md border px-3 py-2 text-small focus:outline-none focus:ring-2 focus:ring-ring";

/**
 * The Watches index with real or Concept, make, model name and decade filters. The list is pre-rendered; filtering happens
 * in the browser and lives in the URL, so a filtered view can be shared.
 */
export function WatchIndex({ posts, facets }: WatchIndexProps) {
  const pathname = usePathname();
  const params = useSearchParams();
  const kind = parseKind(params.get("kind"));
  const make = params.get("make") ?? "";
  const model = params.get("model") ?? "";
  const decade = params.get("decade") ?? "";

  const filters = { kind, make, model, decade };

  // Each select offers what still has Watches under the others, so no combination ends in an empty list.
  const kinds = kindOptions(posts, filters);
  const makes = makeOptions(facets.makes, make);
  const models = modelOptions(posts, filters);
  const decades = decadeOptions(posts, filters);

  // Nothing to tell apart until there's a Concept.
  const showKind = kind !== "" || posts.some(({ watch }) => watch?.concept);

  // Back to Watches on a Watch page returns to this query.
  const query = params.toString();
  useEffect(() => rememberIndexQuery(query), [query]);

  // Filtering needs no navigation, only a new URL, which useSearchParams follows. replaceState is synchronous,
  // unlike router.replace, so a second change made before the re-render still builds on the first.
  const replaceQuery = (next: URLSearchParams) => {
    const nextQuery = next.toString();
    window.history.replaceState(null, "", nextQuery ? `${pathname}?${nextQuery}` : pathname);
  };

  const setFilter = (name: string, value: string) => {
    const next = new URLSearchParams(window.location.search);
    if (value) next.set(name, value);
    else next.delete(name);
    if (name === "make") {
      // A kind, model or decade the new make has no Watches in goes with it.
      const kept = filtersAfterMake(posts, {
        kind: parseKind(next.get("kind")),
        make: value,
        model: next.get("model") ?? "",
        decade: next.get("decade") ?? "",
      });
      if (!kept.kind) next.delete("kind");
      if (!kept.model) next.delete("model");
      if (!kept.decade) next.delete("decade");
    }
    if (value) {
      trackWatchFilter({
        type: name as "kind" | "make" | "model" | "decade",
        value,
        resultCount: posts.filter(({ watch }) =>
          matchesWatchFilters(watch, {
            kind: parseKind(next.get("kind")),
            make: next.get("make") ?? "",
            model: next.get("model") ?? "",
            decade: next.get("decade") ?? "",
          })
        ).length,
      });
    }
    replaceQuery(next);
  };

  const clearFilters = () => replaceQuery(new URLSearchParams());

  const shown = posts.filter(({ watch }) => matchesWatchFilters(watch, filters));
  const filtered = hasWatchFilters(filters);

  return (
    <>
      <div
        role="search"
        aria-label="Filter Watches"
        className={`flex flex-wrap items-end gap-4 ${filtered ? "mb-6" : "mb-12"}`}
      >
        {showKind && (
          <label className="text-small flex flex-col gap-1 font-medium">
            Type
            <select
              className={selectClass}
              value={kind}
              onChange={(e) => setFilter("kind", e.target.value)}
            >
              <option value="">Real and Concept</option>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {k === "real" ? "Real" : "Concept"}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="text-small flex flex-col gap-1 font-medium">
          Make
          <select
            className={selectClass}
            value={make}
            onChange={(e) => setFilter("make", e.target.value)}
          >
            <option value="">All makes</option>
            {makes.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <label className="text-small flex flex-col gap-1 font-medium">
          Model
          <select
            className={selectClass}
            value={model}
            onChange={(e) => setFilter("model", e.target.value)}
          >
            <option value="">All models</option>
            {models.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <label className="text-small flex flex-col gap-1 font-medium">
          Decade
          <select
            className={selectClass}
            value={decade}
            onChange={(e) => setFilter("decade", e.target.value)}
          >
            <option value="">All decades</option>
            {decades.map((d) => (
              <option key={d} value={d}>
                {d}s
              </option>
            ))}
          </select>
        </label>
        {/* With no results the empty state below carries the button. */}
        {filtered && shown.length > 0 && (
          <button
            type="button"
            onClick={clearFilters}
            className="text-small text-muted-foreground hover:text-foreground py-2 underline underline-offset-4 transition-colors"
          >
            Clear filters
          </button>
        )}
      </div>
      {filtered && (
        <p role="status" className="text-small text-muted-foreground mb-6">
          {shown.length === 1 ? "1 Watch" : `${shown.length} Watches`}
        </p>
      )}
      {filtered && shown.length === 0 ? (
        <div className="py-12 text-center">
          <p className="text-muted-foreground mb-4">No Watch matches these filters.</p>
          <button
            type="button"
            onClick={clearFilters}
            className="text-small hover:text-foreground underline underline-offset-4"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <PostList posts={shown} />
      )}
    </>
  );
}
