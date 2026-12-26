import type { ReactNode } from "react";
import Link from "next/link";
import { getPostsByArea, type Watch } from "@/lib/api";
import { basedOnPost } from "@/lib/watches";

interface WatchSpecsProps {
  watch: Watch;
}

function production(watch: Watch): string | null {
  if (watch.productionStart == null) return null;
  if (watch.inProduction) return `${watch.productionStart}–present (in production)`;
  return `${watch.productionStart}–${watch.productionEnd}`;
}

/** The real Reference a Concept starts from, linked when the site has a Post on it. */
async function basedOn(watch: Watch): Promise<ReactNode> {
  if (!watch.basedOn) return null;
  const post = basedOnPost(await getPostsByArea("watches"), watch);
  return post ? (
    <Link href={`/${post.area}/${post.slug}`} className="underline underline-offset-4">
      {watch.basedOn}
    </Link>
  ) : (
    watch.basedOn
  );
}

/** The key specs of one Reference or Concept, at a glance. Rows without a value are left out. */
export async function WatchSpecs({ watch }: WatchSpecsProps) {
  const rows: [string, ReactNode][] = [
    ["Make", watch.make],
    [watch.concept ? "Invented reference" : "Reference", watch.reference],
    ["Based on", await basedOn(watch)],
    ["Model", watch.modelName],
    ["Variants", watch.variants.length > 0 ? watch.variants.join(", ") : null],
    ["Production", production(watch)],
    ["Case diameter", watch.caseDiameterMm != null ? `${watch.caseDiameterMm} mm` : null],
    ["Calibre", watch.calibre],
    ["Case material", watch.caseMaterial],
    [
      "Water resistance",
      watch.waterResistanceM != null
        ? `${watch.waterResistanceM} m (${watch.waterResistanceFt} ft)`
        : null,
    ],
  ];

  return (
    <section
      aria-label="Specifications"
      className="border-border bg-card mb-12 max-w-3xl rounded-lg border p-6"
    >
      {watch.concept && (
        <p className="mb-4">
          <strong>Concept.</strong> I imagined this watch. {watch.make} has never made it, and has
          nothing to do with this Post.
        </p>
      )}
      <dl className="text-small grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {rows
          .filter(([, value]) => value !== null)
          .map(([term, value]) => (
            <div key={term} className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{term}</dt>
              <dd className="text-right font-medium">{value}</dd>
            </div>
          ))}
      </dl>
    </section>
  );
}
