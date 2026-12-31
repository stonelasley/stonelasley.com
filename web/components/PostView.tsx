import { BackToIndexLink } from "@/components/BackToIndexLink";
import { Container } from "@/components/Container";
import { DraftBadge } from "@/components/DraftBadge";
import { Prose } from "@/components/Prose";
import { Tag } from "@/components/Tag";
import { RecipeDetails } from "@/components/RecipeDetails";
import { WatchSpecs } from "@/components/WatchSpecs";
import { MakeLinks } from "@/components/MakeLinks";
import { PostAnalytics } from "@/components/PostAnalytics";
import type { Post } from "@/lib/api";
import type { ContentArea } from "@/lib/areas";
import { generateBlogPostingJsonLd, generateRecipeJsonLd } from "@/lib/metadata";
import { formatDate } from "@/lib/utils";
import { highlightCode } from "@/lib/syntax-highlighting";
import {
  hasTaskList,
  markdownHeadings,
  markdownToHtml,
  MIN_CONTENTS_SECTIONS,
} from "@/lib/markdown";
import { PostContents } from "@/components/PostContents";
import { TaskListTicks } from "@/components/TaskListTicks";
import { BackToTop } from "@/components/BackToTop";

/** One Post's page body: shared by the static route and the unlocked (Private Post) route. */
export async function PostView({
  area,
  post,
  structuredData = true,
}: {
  area: ContentArea;
  post: Post;
  /** JSON-LD for crawlers; off for Private Posts, so their description never leaks. */
  structuredData?: boolean;
}) {
  const { recipe } = post;
  const sections = markdownHeadings(post.body).filter((heading) => heading.level === 2);
  const contents = sections.length >= MIN_CONTENTS_SECTIONS ? sections : null;

  // Convert Markdown to HTML (a Recipe's braced amounts become scalable spans), then highlight code blocks
  const html = await highlightCode(await markdownToHtml(post.body, { amounts: recipe != null }));

  return (
    <article>
      {structuredData && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(
              recipe ? generateRecipeJsonLd(post, recipe) : generateBlogPostingJsonLd(post)
            ),
          }}
        />
      )}
      <Container className="py-16 md:py-24 print:py-0">
        <BackToIndexLink
          area={area.slug}
          className="text-muted-foreground hover:text-foreground no-print text-small mb-8 inline-flex items-center gap-2 transition-colors"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 20 20"
            fill="currentColor"
            className="h-4 w-4"
          >
            <path
              fillRule="evenodd"
              d="M17 10a.75.75 0 01-.75.75H5.612l4.158 3.96a.75.75 0 11-1.04 1.08l-5.5-5.25a.75.75 0 010-1.08l5.5-5.25a.75.75 0 111.04 1.08L5.612 9.25H16.25A.75.75 0 0117 10z"
              clipRule="evenodd"
            />
          </svg>
          Back to {area.name}
        </BackToIndexLink>

        <header className="mb-12 max-w-3xl">
          <h1 className="text-title mb-4 font-bold tracking-tight">{post.title}</h1>
          {post.draft && (
            <p className="mb-4">
              <DraftBadge />
            </p>
          )}
          <div className="text-muted-foreground text-small">
            <time dateTime={post.date}>{formatDate(post.date)}</time>
          </div>
          {post.tags.length > 0 && (
            <div className="mt-6 flex flex-wrap gap-2">
              {post.tags.map((tag) => (
                <Tag key={tag} tag={tag} />
              ))}
            </div>
          )}
        </header>

        {/* A Make Post has no Reference, so no specs. */}
        {post.watch?.reference != null && <WatchSpecs watch={post.watch} />}

        {/* Keyed, so another Recipe starts again at one batch, in step with its body's amounts. */}
        {recipe && (
          <RecipeDetails key={post.slug} recipe={recipe} slug={post.slug} title={post.title} />
        )}
        <div
          className={contents ? "lg:grid lg:grid-cols-[minmax(0,65ch)_16rem] lg:gap-12" : undefined}
        >
          {contents && <PostContents headings={contents} />}
          {/* Relative, so PostAnalytics' read-depth sentinels sit at fractions of the body's height. */}
          <div
            className="relative"
            data-analytics-location="post_body"
            data-analytics-private={post.audiencePublic ? undefined : ""}
          >
            <Prose>
              <div dangerouslySetInnerHTML={{ __html: html }} />
            </Prose>
            {hasTaskList(post.body) && <TaskListTicks key={`ticks-${post.id}`} postId={post.id} />}
            <PostAnalytics
              key={post.slug}
              post={{
                area: area.slug,
                slug: post.slug,
                tags: post.tags,
                title: post.title,
                audience: post.audiencePublic ? "public" : "private",
              }}
            />
          </div>
        </div>

        <BackToTop />

        {post.watch && <MakeLinks slug={post.slug} watch={post.watch} />}
      </Container>
    </article>
  );
}
