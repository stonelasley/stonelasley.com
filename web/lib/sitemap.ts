import type { PostSummary } from "./api";
import type { AreaSlug } from "./areas";

/** The newest date among published Posts, in one Content Area or overall; undefined when there are none. */
export function newestPostDate(posts: PostSummary[], area?: AreaSlug): Date | undefined {
  let newest: string | undefined;
  for (const post of posts) {
    if (post.draft || (area !== undefined && post.area !== area)) continue;
    if (newest === undefined || post.date > newest) newest = post.date;
  }
  return newest === undefined ? undefined : new Date(newest);
}
