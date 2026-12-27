import { getPost } from "@/lib/api";
import { siteConfig } from "@/site.config";

/**
 * Where the homepage's "How this site was built" button goes, or null while its Post isn't published.
 * Preview builds include Drafts, so the Post existing there doesn't mean it's live; production simply has no Post
 * until it's published, and the button stays hidden rather than landing on a 404.
 */
export async function buildStoryHref(lookup: typeof getPost = getPost): Promise<string | null> {
  const { area, slug } = siteConfig.home.buildStory;
  const post = await lookup(area, slug);
  return post ? `/${area}/${slug}` : null;
}
