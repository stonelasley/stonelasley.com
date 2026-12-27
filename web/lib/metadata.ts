import type { Metadata } from "next";
import { siteConfig } from "@/site.config";
import type { Macros, Post, Recipe } from "./api";
import { resizedImage } from "./images";
import { ingredientText } from "./recipe";

// Stable ids for the site's entities, so every page's JSON-LD points at the same Person and WebSite.
const PERSON_ID = `${siteConfig.url}/#person`;
const WEBSITE_ID = `${siteConfig.url}/#website`;

/** The feeds, advertised in every page's head so readers and crawlers can discover them. */
export const feedAlternateTypes = {
  "application/rss+xml": [{ url: `${siteConfig.url}/feed.xml`, title: siteConfig.name }],
  "application/feed+json": [{ url: `${siteConfig.url}/feed.json`, title: siteConfig.name }],
};

const author = {
  "@type": "Person",
  "@id": PERSON_ID,
  name: siteConfig.author.name,
  url: siteConfig.url,
};

export function constructMetadata({
  title = siteConfig.name,
  description = siteConfig.description,
  image,
  type = "website",
  noIndex = false,
  path,
  privatePost = false,
}: {
  title?: string;
  description?: string;
  /** An absolute image URL for link previews; app/opengraph-image.tsx's card when there's none. */
  image?: string;
  type?: "website" | "article";
  noIndex?: boolean;
  /** The page's own path, such as "/recipes/oats"; sets the canonical URL and og:url. */
  path?: string;
  /** A Private Post: noindex and no description anywhere, so nothing leaks to crawlers or link previews. */
  privatePost?: boolean;
} = {}): Metadata {
  if (privatePost) {
    return {
      alternates: { types: feedAlternateTypes },
      title,
      openGraph: { type, title, siteName: siteConfig.name },
      twitter: { card: "summary", title },
      robots: { index: false, follow: false },
    };
  }
  const url = path ? `${siteConfig.url}${path}` : siteConfig.url;
  // Cropped to the 1.91:1 card link previews use, where Cloudflare can resize it. Named outright, since a
  // page's own openGraph replaces the one app/opengraph-image.tsx would have given it.
  const preview = image ? resizedImage(image, 1200, 630 / 1200) : "/opengraph-image";
  return {
    alternates: { ...(path && { canonical: url }), types: feedAlternateTypes },
    title: {
      default: title,
      template: `%s | ${siteConfig.name}`,
    },
    description,
    keywords: [...siteConfig.profile.knowsAbout],
    authors: [{ name: siteConfig.author.name, url: siteConfig.url }],
    creator: siteConfig.author.name,
    openGraph: {
      type,
      locale: "en_US",
      url,
      title,
      description,
      siteName: siteConfig.name,
      images: [{ url: preview, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [preview],
      creator: "@stonelasley",
    },
    metadataBase: new URL(siteConfig.url),
    ...(noIndex && {
      robots: {
        index: false,
        follow: false,
      },
    }),
  };
}

export function generateBlogPostingJsonLd(post: Post) {
  const url = `${siteConfig.url}/${post.area}/${post.slug}`;
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.excerpt,
    ...imageOf(post),
    author,
    publisher: author,
    isPartOf: { "@id": WEBSITE_ID },
    datePublished: post.date,
    keywords: post.tags.join(", "),
    url,
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
  };
}

export function generateRecipeJsonLd(post: Post, recipe: Recipe) {
  const url = `${siteConfig.url}/${post.area}/${post.slug}`;
  return {
    "@context": "https://schema.org",
    "@type": "Recipe",
    name: post.title,
    description: post.excerpt,
    ...imageOf(post),
    author,
    datePublished: post.date,
    prepTime: `PT${recipe.prepTimeMin}M`,
    cookTime: `PT${recipe.cookTimeMin}M`,
    totalTime: `PT${recipe.totalTimeMin}M`,
    recipeYield: `${recipe.servings} servings`,
    recipeIngredient: recipe.ingredients.map((ingredient) =>
      ingredientText(ingredient, { markOptional: true })
    ),
    ...(post.macros && { nutrition: nutritionOf(post.macros) }),
    keywords: post.tags.join(", "),
    url,
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
  };
}

/**
 * The homepage's JSON-LD: the site, and the Person behind it as a ProfilePage's subject, so search engines
 * know who Stone is and what he works on. The profiles in `sameAs` tie this site to his accounts elsewhere.
 */
export function generateProfileJsonLd() {
  const { profile, social } = siteConfig;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": WEBSITE_ID,
        url: siteConfig.url,
        name: siteConfig.name,
        description: siteConfig.description,
        inLanguage: "en-US",
        publisher: { "@id": PERSON_ID },
      },
      {
        "@type": "ProfilePage",
        "@id": `${siteConfig.url}/#profile`,
        url: siteConfig.url,
        name: siteConfig.name,
        isPartOf: { "@id": WEBSITE_ID },
        mainEntity: { "@id": PERSON_ID },
      },
      {
        "@type": "Person",
        "@id": PERSON_ID,
        name: siteConfig.author.name,
        alternateName: "Stone Lasley",
        url: siteConfig.url,
        image: `${siteConfig.url}${siteConfig.author.avatar}`,
        description: siteConfig.intro,
        jobTitle: profile.jobTitle,
        worksFor: { "@type": "Organization", ...profile.worksFor },
        alumniOf: profile.alumniOf.map((name) => ({ "@type": "CollegeOrUniversity", name })),
        homeLocation: {
          "@type": "Place",
          address: {
            "@type": "PostalAddress",
            addressRegion: profile.homeLocation.region,
            addressCountry: profile.homeLocation.country,
          },
        },
        knowsAbout: profile.knowsAbout,
        sameAs: [social.github, social.instagram, social.hevy],
      },
    ],
  };
}

/** The first image in a Post's body, as an absolute URL; null when it has none. */
export function firstImage(post: Post): string | null {
  const match = /!\[[^\]]*\]\((https?:\/\/[^\s)]+)/.exec(post.body);
  return match ? match[1] : null;
}

function imageOf(post: Post) {
  const image = firstImage(post);
  return image ? { image: [image] } : {};
}

function nutritionOf(macros: Macros) {
  return {
    "@type": "NutritionInformation",
    servingSize: "1 serving",
    calories: `${Math.round(macros.kcal)} calories`,
    proteinContent: `${Math.round(macros.protein)} g`,
    carbohydrateContent: `${Math.round(macros.carbs)} g`,
    fatContent: `${Math.round(macros.fat)} g`,
  };
}

export function generateBreadcrumbJsonLd(items: { name: string; url: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: `${siteConfig.url}${item.url}`,
    })),
  };
}
