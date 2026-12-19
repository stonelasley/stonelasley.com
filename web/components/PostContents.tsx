import type { PostHeading } from "@/lib/markdown";

function Links({ headings }: { headings: PostHeading[] }) {
  return (
    <ol className="text-small space-y-2">
      {headings.map((heading) => (
        <li key={heading.id}>
          <a
            href={`#${heading.id}`}
            className="text-muted-foreground hover:text-foreground transition-colors"
          >
            {heading.text}
          </a>
        </li>
      ))}
    </ol>
  );
}

/**
 * A long Post's contents, from its H2s. Below lg it's a collapsed <details> above the body, which
 * works without JavaScript; from lg it's a sticky column beside it. Both are in the markup and CSS
 * picks one, so the layout never waits on a script.
 */
export function PostContents({ headings }: { headings: PostHeading[] }) {
  return (
    <>
      <details className="no-print border-border mb-8 rounded-md border p-4 lg:hidden">
        <summary className="cursor-pointer font-medium">Contents</summary>
        <nav aria-label="Contents" className="mt-4">
          <Links headings={headings} />
        </nav>
      </details>
      <nav
        aria-label="Contents"
        className="no-print sticky top-24 hidden max-h-[calc(100vh-8rem)] self-start overflow-y-auto lg:col-start-2 lg:row-start-1 lg:block"
      >
        <p className="mb-3 font-medium">Contents</p>
        <Links headings={headings} />
      </nav>
    </>
  );
}
