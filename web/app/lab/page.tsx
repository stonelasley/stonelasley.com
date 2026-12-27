import { ArchitectureDiagram } from "@/components/ArchitectureDiagram";
import { Container } from "@/components/Container";
import { DeliveryNumbers } from "@/components/DeliveryNumbers";
import { readLabSnapshot, REPO_URL } from "@/lib/lab";
import { constructMetadata } from "@/lib/metadata";
import { formatDate } from "@/lib/utils";

export const metadata = constructMetadata({
  title: "How this site is built",
  description:
    "The architecture, decision log and delivery numbers behind this site, read from its repo and GitHub each time it's built.",
  path: "/lab",
});

// Each deploy's stages, in order; each runs only if the one before it succeeded (docs/deploy.md).
const deployStages = [
  "Apply D1 migrations",
  "Deploy the Worker",
  "Push the API image to GHCR",
  "Roll out a Container Apps revision",
  "Wait for the API on /health",
  "Build the site on Vercel, fetching this page's numbers",
  "Point the API's revalidate webhook at it",
  "Smoke-test the deployed site",
];

export default function LabPage() {
  const { adrs, delivery } = readLabSnapshot();

  return (
    <Container className="py-16 md:py-24">
      <div className="mb-16 max-w-3xl">
        <h1 className="text-title mb-4 font-bold tracking-tight">How this site is built</h1>
        <p className="text-muted-foreground">
          AI agents write all of this site&apos;s code; I give the direction and the judgment. This
          page shows how the result runs, read from{" "}
          <a href={REPO_URL} className="text-foreground underline underline-offset-4">
            the repo
          </a>{" "}
          and GitHub each time the site is built.
        </p>
      </div>

      <section aria-labelledby="architecture" className="mb-20">
        <h2 id="architecture" className="text-heading mb-8">
          Architecture
        </h2>
        <ArchitectureDiagram />
      </section>

      <section aria-labelledby="delivery" className="mb-20">
        <h2 id="delivery" className="text-heading mb-4">
          Delivery
        </h2>
        <DeliveryNumbers delivery={delivery} />
        <h3 className="mt-12 mb-4 font-semibold">Each deploy</h3>
        <p className="text-muted-foreground mb-4 max-w-3xl">
          GitHub Actions deploys a PR to preview, and a merge to master to production, in the same
          order:
        </p>
        <ol className="text-small grid list-inside list-decimal gap-x-8 gap-y-2 sm:grid-flow-col sm:grid-cols-2 sm:grid-rows-4">
          {deployStages.map((stage) => (
            <li key={stage}>{stage}</li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="decisions">
        <h2 id="decisions" className="text-heading mb-4">
          Decision log
        </h2>
        <p className="text-muted-foreground mb-6 max-w-3xl">
          The architecture decision records in <code className="text-small">docs/adr</code>, each
          with why it was made and what it rules out.
        </p>
        <ol className="border-border divide-border divide-y border-y">
          {adrs.map((adr) => (
            <li
              key={adr.number}
              className="grid gap-1 py-4 sm:grid-cols-[6rem_1fr_auto] sm:items-baseline sm:gap-6"
            >
              <span className="text-small text-muted-foreground tabular-nums">
                ADR {String(adr.number).padStart(4, "0")}
              </span>
              <a
                href={`${REPO_URL}/blob/master/docs/adr/${adr.file}`}
                className="font-medium underline-offset-4 hover:underline"
              >
                {adr.title}
              </a>
              <span className="text-small text-muted-foreground">
                {adr.status.charAt(0).toUpperCase() + adr.status.slice(1)} ·{" "}
                <time dateTime={adr.date}>{formatDate(adr.date)}</time>
              </span>
            </li>
          ))}
        </ol>
      </section>
    </Container>
  );
}
