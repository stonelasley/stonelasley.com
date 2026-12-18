import Link from "next/link";
import { formatDate } from "@/lib/utils";
import type { PostSummary } from "@/lib/api";
import { macrosLabel } from "@/lib/recipe";
import { watchLabel } from "@/lib/watches";
import { DraftBadge } from "./DraftBadge";
import { PostThumbnail } from "./PostThumbnail";

interface PostTileProps {
  post: PostSummary;
  headingLevel?: "h2" | "h3";
}

/** A Post in an area's grid: its hero, then a Watch's make and reference (a Make Post's make, or the tags), title, excerpt and date. A Recipe adds its macros per serving. */
export function PostTile({ post, headingLevel: Heading = "h2" }: PostTileProps) {
  const eyebrow = post.watch ? watchLabel(post.watch) : post.tags.slice(0, 3).join(" · ");
  return (
    <article className="group relative flex flex-col">
      <PostThumbnail
        hero={post.hero}
        area={post.area}
        watch={post.watch}
        variant="card"
        sizes="(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw"
        className="mb-4 aspect-[4/3] w-full rounded-xl"
      />
      {eyebrow && <div className="text-muted-foreground text-small mb-1.5">{eyebrow}</div>}
      <Heading className="text-heading mb-1.5 font-semibold tracking-tight">
        {/* The link covers the card, so the image opens the Post too, with one link to announce. */}
        <Link
          href={`/${post.area}/${post.slug}`}
          className="group-hover:underline after:absolute after:inset-0"
        >
          {post.title}
        </Link>
        {post.draft && (
          <>
            {" "}
            <DraftBadge />
          </>
        )}
      </Heading>
      {post.excerpt && <p className="text-muted-foreground line-clamp-2">{post.excerpt}</p>}
      {post.macros && (
        <p className="text-muted-foreground text-small mt-2">{macrosLabel(post.macros)}</p>
      )}
      <time dateTime={post.date} className="text-muted-foreground text-small mt-2">
        {formatDate(post.date)}
      </time>
    </article>
  );
}
