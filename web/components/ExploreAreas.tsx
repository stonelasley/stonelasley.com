import Link from "next/link";
import { findArea, type ContentArea } from "@/lib/areas";
import type { PostSummary } from "@/lib/api";
import { formatDate } from "@/lib/utils";
import { Container } from "./Container";
import { DraftBadge } from "./DraftBadge";

// The order the homepage introduces the Content Areas in: the work first, then the interests.
const ORDER = ["ai-development", "watches", "recipes", "training"] as const;

// Posts shown per area.
const PER_AREA = 3;

// Alternating column spans so the blocks read as different shapes, not four copies of one card.
const SPANS = [
  "md:col-span-7",
  "md:col-span-5 md:mt-24",
  "md:col-span-5 md:col-start-2",
  "md:col-span-6 md:col-start-7 md:mt-16",
];

/** The Content Areas that have a public Post, in homepage order, each with its newest Posts. */
export function exploreBlocks(posts: PostSummary[]) {
  return ORDER.flatMap((slug) => {
    const area = findArea(slug);
    const newest = posts
      .filter((post) => post.area === slug)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, PER_AREA);
    return area && newest.length > 0 ? [{ area, posts: newest }] : [];
  });
}

/**
 * The homepage's map of the site: one block per Content Area that has Posts.
 * It has a stable id so the hero's button is a plain in-page anchor.
 */
export function ExploreAreas({ posts }: { posts: PostSummary[] }) {
  const blocks = exploreBlocks(posts);
  if (blocks.length === 0) return null;

  return (
    <section id="explore" aria-labelledby="explore-heading" className="scroll-mt-20 pb-24 md:pb-40">
      <Container>
        <h2 id="explore-heading" className="reveal text-title mb-12 font-light md:mb-20">
          Explore my work
        </h2>
        <div className="grid gap-x-12 gap-y-16 md:grid-cols-12 md:gap-y-12">
          {blocks.map(({ area, posts }, index) => (
            <AreaBlock key={area.slug} area={area} posts={posts} index={index} />
          ))}
        </div>
      </Container>
    </section>
  );
}

function AreaBlock({
  area,
  posts,
  index,
}: {
  area: ContentArea;
  posts: PostSummary[];
  index: number;
}) {
  return (
    <div
      data-testid="explore-area"
      data-area={area.slug}
      className={`reveal border-foreground border-t-2 pt-6 ${SPANS[index % SPANS.length]}`}
    >
      <p
        className="text-title text-muted-foreground font-extralight tabular-nums"
        aria-hidden="true"
      >
        {String(index + 1).padStart(2, "0")}
      </p>
      <h3 className="text-heading mt-4 font-medium">
        <Link href={`/${area.slug}`} className="hover:underline">
          {area.name}
        </Link>
      </h3>
      <p className="text-muted-foreground mt-2">{area.description}</p>
      <ul className="border-border mt-6 divide-y border-y">
        {posts.map((post) => (
          <li key={post.id}>
            <Link
              href={`/${post.area}/${post.slug}`}
              className="flex items-baseline justify-between gap-4 py-3 hover:underline"
            >
              <span>
                {post.title} {post.draft && <DraftBadge />}
              </span>
              <time
                dateTime={post.date}
                className="text-muted-foreground text-small shrink-0 tabular-nums"
              >
                {formatDate(post.date)}
              </time>
            </Link>
          </li>
        ))}
      </ul>
      <Link
        href={`/${area.slug}`}
        className="text-small mt-4 inline-block font-semibold underline-offset-4 hover:underline"
      >
        All {area.name} <span aria-hidden="true">→</span>
      </Link>
    </div>
  );
}
