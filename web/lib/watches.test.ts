import { describe, expect, it } from "vitest";
import type { PostSummary } from "./api";
import {
  basedOnPost,
  conceptsFromMake,
  decadeOptions,
  filtersAfterMake,
  hasWatchFilters,
  kindOptions,
  makeOptions,
  makePostFor,
  matchesWatchFilters,
  modelOptions,
  moreFromMake,
  parseKind,
  watchLabel,
} from "./watches";

function post(
  slug: string,
  date: string,
  make: string,
  reference: string | null,
  modelName: string | null,
  decades: number[] = [],
  concept = false
): PostSummary {
  return {
    id: slug,
    title: slug,
    slug,
    area: "watches",
    date,
    tags: [],
    excerpt: "",
    hero: null,
    watch: { make, reference, modelName, decades, concept, variants: [] },
    draft: false,
    macros: null,
  };
}

const rolex = post("rolex", "2026-07-01", "Rolex", null, null);
const sub16610 = post(
  "rolex-16610",
  "2026-08-01",
  "Rolex",
  "16610",
  "Submariner Date",
  [1980, 1990, 2000, 2010]
);
const sub126610 = post("rolex-126610ln", "2026-08-02", "Rolex", "126610LN", "Submariner Date", [
  2020,
]);
const nautilus = post(
  "patek-5711",
  "2026-08-03",
  "Patek Philippe",
  "5711",
  "Nautilus",
  [2000, 2010, 2020]
);
const posts = [nautilus, sub126610, sub16610, rolex];

const none = { kind: "" as const, make: "", model: "", decade: "" };

describe("watchLabel", () => {
  it("shows a Make Post by its make", () => {
    expect(watchLabel({ make: "Seiko", reference: null, concept: false })).toBe("Seiko");
  });

  it("shows a Reference Post by make and reference", () => {
    expect(watchLabel({ make: "Seiko", reference: "6105", concept: false })).toBe("Seiko · 6105");
  });
});

describe("matchesWatchFilters", () => {
  it("keeps a Make Post under its make", () => {
    expect(matchesWatchFilters(rolex.watch, { ...none, make: "Rolex" })).toBe(true);
  });

  it("drops a Make Post under a model", () => {
    expect(matchesWatchFilters(rolex.watch, { ...none, model: "Submariner Date" })).toBe(false);
  });

  it("drops a Make Post under a decade", () => {
    expect(matchesWatchFilters(rolex.watch, { ...none, decade: "1980" })).toBe(false);
  });

  it("drops a Post with no watch", () => {
    expect(matchesWatchFilters(null, none)).toBe(false);
  });

  it("keeps a Reference under its make, model and decade", () => {
    expect(
      matchesWatchFilters(sub16610.watch, {
        kind: "",
        make: "Rolex",
        model: "Submariner Date",
        decade: "1980",
      })
    ).toBe(true);
  });
});

describe("modelOptions", () => {
  it("offers every model with no filters, without Make Posts", () => {
    expect(modelOptions(posts, none)).toEqual(["Nautilus", "Submariner Date"]);
  });

  it("narrows to the make", () => {
    expect(modelOptions(posts, { ...none, make: "Patek Philippe" })).toEqual(["Nautilus"]);
  });

  it("narrows to the decade", () => {
    expect(modelOptions(posts, { ...none, decade: "1980" })).toEqual(["Submariner Date"]);
    expect(modelOptions(posts, { ...none, decade: "2020" })).toEqual([
      "Nautilus",
      "Submariner Date",
    ]);
  });

  it("keeps a model from the URL listed when nothing matches it", () => {
    const filters = {
      kind: "" as const,
      make: "Patek Philippe",
      model: "Submariner Date",
      decade: "",
    };
    expect(modelOptions(posts, filters)).toEqual(["Nautilus", "Submariner Date"]);
  });
});

describe("decadeOptions", () => {
  it("offers every decade with no filters, ascending", () => {
    expect(decadeOptions(posts, none)).toEqual([1980, 1990, 2000, 2010, 2020]);
  });

  it("narrows to the make", () => {
    expect(decadeOptions(posts, { ...none, make: "Patek Philippe" })).toEqual([2000, 2010, 2020]);
  });

  it("narrows to the model", () => {
    expect(decadeOptions(posts, { ...none, model: "Nautilus" })).toEqual([2000, 2010, 2020]);
  });

  it("keeps a decade from the URL listed when nothing matches it", () => {
    const filters = { kind: "" as const, make: "Patek Philippe", model: "", decade: "1940" };
    expect(decadeOptions(posts, filters)).toEqual([1940, 2000, 2010, 2020]);
  });
});

describe("makeOptions", () => {
  it("lists every make, plus one the URL brought", () => {
    expect(makeOptions(["Patek Philippe", "Rolex"], "")).toEqual(["Patek Philippe", "Rolex"]);
    expect(makeOptions(["Patek Philippe", "Rolex"], "Omega")).toEqual([
      "Omega",
      "Patek Philippe",
      "Rolex",
    ]);
  });
});

describe("filtersAfterMake", () => {
  it("drops a model and decade the new make has none of", () => {
    const filters = {
      kind: "" as const,
      make: "Patek Philippe",
      model: "Submariner Date",
      decade: "1980",
    };
    expect(filtersAfterMake(posts, filters)).toEqual({
      kind: "",
      make: "Patek Philippe",
      model: "",
      decade: "",
    });
  });

  it("keeps a model and decade that still fit", () => {
    const filters = { kind: "" as const, make: "Rolex", model: "Submariner Date", decade: "2010" };
    expect(filtersAfterMake(posts, filters)).toEqual(filters);
  });

  it("drops only the decade the kept model lacks", () => {
    const filters = { kind: "" as const, make: "Rolex", model: "Submariner Date", decade: "1940" };
    expect(filtersAfterMake(posts, filters)).toEqual({ ...filters, decade: "" });
  });

  it("leaves the filters alone when the make is cleared", () => {
    const filters = { kind: "" as const, make: "", model: "Nautilus", decade: "2000" };
    expect(filtersAfterMake(posts, filters)).toBe(filters);
  });
});

describe("hasWatchFilters", () => {
  it("is true when any filter is set", () => {
    expect(hasWatchFilters(none)).toBe(false);
    expect(hasWatchFilters({ ...none, decade: "2010" })).toBe(true);
  });
});

describe("moreFromMake", () => {
  it("lists the make's other References, newest first", () => {
    expect(moreFromMake(posts, { slug: "rolex-16610", make: "Rolex" })).toEqual([sub126610]);
  });

  it("lists every Reference from the Make Post", () => {
    expect(moreFromMake(posts, { slug: "rolex", make: "Rolex" })).toEqual([sub126610, sub16610]);
  });

  it("is empty for a make's only Reference", () => {
    expect(moreFromMake(posts, { slug: "patek-5711", make: "Patek Philippe" })).toEqual([]);
  });

  it("is empty on a Make Post whose make has no References", () => {
    const omega = post("omega", "2026-09-01", "Omega", null, null);
    expect(moreFromMake([...posts, omega], { slug: "omega", make: "Omega" })).toEqual([]);
  });
});

describe("makePostFor", () => {
  it("finds the make's Make Post", () => {
    expect(makePostFor(posts, "Rolex")).toBe(rolex);
  });

  it("is undefined for a make without one", () => {
    expect(makePostFor(posts, "Patek Philippe")).toBeUndefined();
  });
});

describe("Concepts", () => {
  const bronze = post(
    "rolex-concept-126610bz",
    "2026-08-04",
    "Rolex",
    "126610BZ",
    "Submariner Date",
    [],
    true
  );
  const all = [bronze, ...posts];

  it("are labelled", () => {
    expect(watchLabel(bronze.watch!)).toBe("Rolex · 126610BZ · Concept");
  });

  it("are told apart by the kind filter, with Make Posts counted as real", () => {
    const shown = (kind: "real" | "concept") =>
      all.filter(({ watch }) => matchesWatchFilters(watch, { ...none, kind }));
    expect(shown("concept")).toEqual([bronze]);
    expect(shown("real")).toEqual(posts);
  });

  it("offer only the kinds the other filters leave, plus the chosen one", () => {
    expect(kindOptions(all, none)).toEqual(["real", "concept"]);
    expect(kindOptions(all, { ...none, make: "Patek Philippe" })).toEqual(["real"]);
    expect(kindOptions(all, { ...none, kind: "concept", decade: "1980" })).toEqual([
      "real",
      "concept",
    ]);
  });

  it("read an unknown kind in the URL as both", () => {
    expect(parseKind("concept")).toBe("concept");
    expect(parseKind("imaginary")).toBe("");
    expect(parseKind(null)).toBe("");
  });

  it("drop the kind when the new make has none", () => {
    const filters = { ...none, kind: "concept" as const, make: "Patek Philippe" };
    expect(filtersAfterMake(all, filters)).toEqual({ ...filters, kind: "" });
  });

  it("stay out of a make's References and get their own list", () => {
    const current = { slug: "rolex", make: "Rolex" };
    expect(moreFromMake(all, current)).toEqual([sub126610, sub16610]);
    expect(conceptsFromMake(all, current)).toEqual([bronze]);
    expect(conceptsFromMake(all, { ...current, slug: bronze.slug })).toEqual([]);
  });

  it("find the real Reference they're based on, ignoring case", () => {
    expect(basedOnPost(all, { make: "Rolex", basedOn: "126610ln" })).toBe(sub126610);
    expect(basedOnPost(all, { make: "Rolex", basedOn: "126610BZ" })).toBeUndefined();
    expect(basedOnPost(all, { make: "Rolex", basedOn: null })).toBeUndefined();
  });

  it("find it by a variant, preferring a Post on that exact reference", () => {
    const withVariants = (original: PostSummary, variants: string[]) => ({
      ...original,
      watch: { ...original.watch!, variants },
    });
    const covering = withVariants(sub16610, ["16610LV", "126610LN"]);
    const some = [bronze, covering, sub126610];
    expect(basedOnPost(some, { make: "Rolex", basedOn: "16610lv" })).toBe(covering);
    expect(basedOnPost(some, { make: "Rolex", basedOn: "126610LN" })).toBe(sub126610);
  });
});
