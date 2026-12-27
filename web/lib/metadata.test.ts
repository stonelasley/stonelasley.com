import { describe, expect, it } from "vitest";
import type { Post } from "./api";
import {
  constructMetadata,
  feedAlternateTypes,
  firstImage,
  generateBlogPostingJsonLd,
  generateProfileJsonLd,
  generateRecipeJsonLd,
} from "./metadata";

const post: Post = {
  id: "01JBX5Q7Z9K3M8N2P4R6T0V1W2",
  title: "Testing at the seams",
  slug: "testing-at-the-seams",
  area: "ai-development",
  date: "2026-10-01",
  tags: ["testing"],
  excerpt: "A Post.",
  draft: false,
  audiencePublic: true,
  body: 'Intro.\n\n![A dot](https://img.stonelasley.com/dot.png "Dot")\n\n![Second](https://img.stonelasley.com/b.png)',
  recipe: null,
  macros: null,
  watch: null,
};

describe("firstImage", () => {
  it("finds the first absolute image in the body", () => {
    expect(firstImage(post)).toBe("https://img.stonelasley.com/dot.png");
  });

  it("is null without one", () => {
    expect(firstImage({ ...post, body: "No pictures. ![Local](./dot.png)" })).toBeNull();
  });
});

describe("generateBlogPostingJsonLd", () => {
  it("names the author by the site's Person id, with its image", () => {
    const jsonLd = generateBlogPostingJsonLd(post);

    expect(jsonLd.author).toMatchObject({ "@id": "https://stonelasley.com/#person" });
    expect(jsonLd.image).toEqual(["https://img.stonelasley.com/dot.png"]);
  });

  it("leaves image out when the Post has none", () => {
    expect(generateBlogPostingJsonLd({ ...post, body: "Words." })).not.toHaveProperty("image");
  });
});

describe("generateRecipeJsonLd", () => {
  const recipe = {
    prepTimeMin: 5,
    cookTimeMin: 10,
    restTimeMin: 0,
    totalTimeMin: 15,
    servings: 2,
    difficulty: "Easy" as const,
    ovenTempC: null,
    ovenTempF: null,
    ingredients: [],
  };

  it("carries nutrition per serving from the macros", () => {
    const jsonLd = generateRecipeJsonLd(
      { ...post, macros: { protein: 30.4, carbs: 27, fat: 6.6, kcal: 289.5 } },
      recipe
    );

    expect(jsonLd.nutrition).toEqual({
      "@type": "NutritionInformation",
      servingSize: "1 serving",
      calories: "290 calories",
      proteinContent: "30 g",
      carbohydrateContent: "27 g",
      fatContent: "7 g",
    });
  });
});

describe("generateProfileJsonLd", () => {
  const graph = generateProfileJsonLd()["@graph"];
  const person = graph.find((node) => node["@type"] === "Person");

  it("describes the Person as the ProfilePage's subject", () => {
    expect(graph.find((node) => node["@type"] === "ProfilePage")).toMatchObject({
      mainEntity: { "@id": "https://stonelasley.com/#person" },
    });
    expect(person).toMatchObject({ name: "Stone C. Lasley", jobTitle: expect.any(String) });
  });

  it("links profiles elsewhere, but not contact links", () => {
    expect(person?.sameAs).toContain("https://github.com/stonelasley");
    expect(person?.sameAs).not.toContainEqual(expect.stringMatching(/wa\.link|mailto:/));
  });
});

describe("constructMetadata", () => {
  const types = {
    "application/rss+xml": [{ url: "https://stonelasley.com/feed.xml", title: "Stone C. Lasley" }],
    "application/feed+json": [
      { url: "https://stonelasley.com/feed.json", title: "Stone C. Lasley" },
    ],
  };

  it("advertises both feeds beside the canonical URL", () => {
    expect(constructMetadata({ path: "/recipes/oats" }).alternates).toEqual({
      canonical: "https://stonelasley.com/recipes/oats",
      types,
    });
  });

  it("advertises both feeds without a canonical when there is no path", () => {
    expect(constructMetadata().alternates).toEqual({ types });
  });

  it("advertises both feeds on noindex pages", () => {
    expect(constructMetadata({ noIndex: true }).alternates?.types).toEqual(types);
  });

  it("advertises both feeds on Private Posts", () => {
    expect(constructMetadata({ privatePost: true }).alternates?.types).toEqual(types);
  });

  it("exports the same types object", () => {
    expect(feedAlternateTypes).toEqual(types);
  });
});
