import { cn } from "@/lib/utils";

// /lab's diagram of the real request paths, each box taken from docs/deploy.md, docs/adr, worker/wrangler.jsonc
// and api/README.md. Plain HTML and CSS, so it reflows at phone width and follows the theme tokens.

interface Box {
  where: string;
  name: string;
  does: string;
}

/** One step of a path: the boxes at it, and what crosses to the next step. */
interface Step {
  boxes: Box[];
  then?: string;
}

const serving: Step[] = [
  {
    boxes: [
      {
        where: "Anywhere",
        name: "Your browser",
        does: "Gets pages from Vercel. Post images load straight from R2, never through the API.",
      },
    ],
    then: "Static pages from Vercel's CDN",
  },
  {
    boxes: [
      {
        where: "Vercel",
        name: "Next.js 16 site",
        does: "Every public page is prerendered when the site is built, from the API's data. Search and Private Posts call the API per request.",
      },
    ],
    then: "HTTPS, while building, and for search and Private Posts",
  },
  {
    boxes: [
      {
        where: "Azure Container Apps",
        name: ".NET 10 API",
        does: "The only reader and writer of the data (ADR 0001). Scales to zero between requests (ADR 0003).",
      },
    ],
    then: "One bearer secret, at data.stonelasley.com",
  },
  {
    boxes: [
      {
        where: "Cloudflare Workers",
        name: "Data proxy",
        does: "Checks the secret and passes each query to its binding. No domain logic.",
      },
    ],
    then: "Bindings",
  },
  {
    boxes: [
      {
        where: "Cloudflare",
        name: "D1",
        does: "Posts, makes, foods, Clients and their Access Code hashes, and the keyword index.",
      },
      {
        where: "Cloudflare",
        name: "Vectorize",
        does: "Embeddings of each Post's chunks, for the vector half of search (ADR 0004).",
      },
      {
        where: "Cloudflare",
        name: "R2",
        does: "Post images under content-hash keys, served to browsers from img.stonelasley.com.",
      },
      {
        where: "Cloudflare",
        name: "Workers AI",
        does: "bge-base-en-v1.5 embeds chunks at ingest and each search query.",
      },
    ],
  },
];

const publishing: Step[] = [
  {
    boxes: [
      {
        where: "GitHub, private",
        name: "Content repo",
        does: "Every Post, public and private, is a Markdown file with frontmatter (ADR 0002).",
      },
    ],
    then: "A merge to main",
  },
  {
    boxes: [
      {
        where: "GitHub Actions",
        name: "sl ingest",
        does: "Sends the whole set: a manifest of content hashes, each new or changed Post, then a commit.",
      },
    ],
    then: "The ingest token",
  },
  {
    boxes: [
      {
        where: "Azure Container Apps",
        name: ".NET 10 API",
        does: "Validates every Post, then stores it in D1, its images in R2 and its chunks in Vectorize, all through the Worker.",
      },
    ],
    then: "The revalidate webhook",
  },
  {
    boxes: [
      {
        where: "Vercel",
        name: "Next.js 16 site",
        does: "Re-renders every page from the API's fresh data.",
      },
    ],
  },
];

export function ArchitectureDiagram() {
  return (
    <div className="grid gap-12 lg:grid-cols-2 lg:gap-16">
      <Path title="Serving a page" steps={serving} />
      <Path title="Publishing a Post" steps={publishing} />
    </div>
  );
}

function Path({ title, steps }: { title: string; steps: Step[] }) {
  return (
    <figure>
      <figcaption className="mb-4 font-semibold">{title}</figcaption>
      <ol>
        {steps.map((step) => (
          <li key={step.boxes[0].name}>
            <div className={cn("grid gap-3", step.boxes.length > 1 && "grid-cols-2")}>
              {step.boxes.map((box) => (
                <div key={box.name} className="border-border bg-card rounded-lg border p-4">
                  <p className="text-small text-muted-foreground">{box.where}</p>
                  <p className="font-semibold">{box.name}</p>
                  <p className="text-small text-muted-foreground mt-2">{box.does}</p>
                </div>
              ))}
            </div>
            {step.then && <Arrow label={step.then} />}
          </li>
        ))}
      </ol>
    </figure>
  );
}

/**
 * A down arrow to the next step, labelled with what crosses it. Drawn with backgrounds, not borders:
 * globals.css sets every border's color outside Tailwind's layers, so a border color utility loses to it.
 */
function Arrow({ label }: { label: string }) {
  return (
    <p className="text-small text-muted-foreground flex items-center gap-4 py-2 pl-6">
      <span
        aria-hidden="true"
        className="bg-muted-foreground relative h-10 w-px shrink-0 opacity-60"
      >
        <span className="bg-muted-foreground absolute bottom-0 left-1/2 h-2 w-2.5 -translate-x-1/2 [clip-path:polygon(0_0,100%_0,50%_100%)]" />
      </span>
      {label}
    </p>
  );
}
