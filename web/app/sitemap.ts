import { MetadataRoute } from "next";
import { getAllPosts, getSplit } from "@/lib/api";
import { contentAreas } from "@/lib/areas";
import { newestPostDate } from "@/lib/sitemap";
import { siteConfig } from "@/site.config";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const posts = (await getAllPosts()).filter((post) => !post.draft); // Drafts never go in the sitemap

  const newest = newestPostDate(posts);
  const { routines } = await getSplit(); // /workouts is a 404 until there is a split

  return [
    {
      url: siteConfig.url,
      ...(newest && { lastModified: newest }),
      changeFrequency: "weekly",
      priority: 1,
    },
    ...contentAreas.map((area) => ({
      url: `${siteConfig.url}/${area.slug}`,
      ...(newestPostDate(posts, area.slug) && { lastModified: newestPostDate(posts, area.slug) }),
      changeFrequency: "weekly" as const,
      priority: 0.9,
    })),
    {
      url: `${siteConfig.url}/lab`,
      lastModified: new Date(), // its numbers are as of each build
      changeFrequency: "weekly",
      priority: 0.5,
    },
    ...(routines.length > 0
      ? [
          {
            url: `${siteConfig.url}/workouts`,
            changeFrequency: "weekly" as const,
            priority: 0.5,
          },
        ]
      : []),
    ...posts.map((post) => ({
      url: `${siteConfig.url}/${post.area}/${post.slug}`,
      lastModified: new Date(post.date),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];
}
