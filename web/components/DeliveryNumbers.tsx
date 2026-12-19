import type { ReactNode } from "react";
import { formatDuration } from "@/lib/delivery";
import type { Delivery, FetchedDelivery } from "@/lib/lab";
import { formatDate } from "@/lib/utils";

interface Stat {
  label: string;
  value: string | null; // null when GitHub didn't answer for it
  note: ReactNode;
}

function percent(part: number, whole: number): string | null {
  return whole > 0 ? `${Math.round((part / whole) * 100)}%` : null;
}

function stats(delivery: FetchedDelivery): Stat[] {
  const { mergedPrs, agentCommits, timeToMerge, prGate } = delivery;
  const missing = "GitHub didn't answer this one when the site was built.";
  return [
    {
      label: "PRs merged",
      value: mergedPrs?.toLocaleString("en-US") ?? null,
      note: "All time, including PRs stacked on another PR's branch.",
    },
    {
      label: "Agent-authored commits",
      value: agentCommits && percent(agentCommits.tagged, agentCommits.total),
      note: agentCommits ? (
        <>
          {agentCommits.tagged} of the {agentCommits.total} commits on master have a{" "}
          <code className="text-small whitespace-nowrap">Claude-Session:</code> line, which Claude
          Code adds to the commits it writes. An agent&apos;s commit without one isn&apos;t counted,
          so this is a floor.
        </>
      ) : (
        missing
      ),
    },
    {
      label: "Median time to merge",
      value: timeToMerge?.medianMs != null ? formatDuration(timeToMerge.medianMs) : null,
      note: timeToMerge
        ? `From opened to merged, across the ${timeToMerge.prs} PRs merged since ${formatDate(timeToMerge.since)}.`
        : missing,
    },
    {
      label: "PR Gate pass rate",
      value: prGate && percent(prGate.passed, prGate.passed + prGate.failed),
      note: prGate
        ? [
            `${prGate.passed} of the last ${prGate.passed + prGate.failed + prGate.other} completed runs of Code Quality & Tests passed, and ${prGate.failed} failed.`,
            prGate.other > 0 && `${prGate.other} cancelled or skipped count as neither.`,
            "A run re-run until it passed counts as passed.",
          ]
            .filter(Boolean)
            .join(" ")
        : missing,
    },
  ];
}

/** /lab's delivery numbers, or why there are none. Never old numbers: each build fetches its own. */
export function DeliveryNumbers({ delivery }: { delivery: Delivery }) {
  if (delivery.status !== "fetched") {
    return (
      <p className="border-border text-muted-foreground rounded-lg border p-6">
        Delivery numbers are unavailable for this build.{" "}
        {delivery.status === "failed"
          ? "GitHub didn't answer while the site was built, so there are none rather than old ones."
          : "This build didn't ask GitHub for them."}
      </p>
    );
  }

  return (
    <>
      <p className="text-muted-foreground mb-6">
        From GitHub, as of <time dateTime={delivery.asOf}>{formatDate(delivery.asOf)}</time>, when
        this version of the site was built.
      </p>
      <dl className="grid gap-4 sm:grid-cols-2">
        {stats(delivery).map((stat) => (
          <div key={stat.label} className="border-border bg-card rounded-lg border p-6">
            <dt className="text-small text-muted-foreground">{stat.label}</dt>
            <dd className="text-title mt-2 font-light tabular-nums">
              {stat.value ?? <span className="text-heading">Unavailable</span>}
            </dd>
            <dd className="text-small text-muted-foreground mt-3">{stat.note}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
