import { notFound } from "next/navigation";
import { Container } from "@/components/Container";
import { getSplit, type Split } from "@/lib/api";
import { constructMetadata } from "@/lib/metadata";
import { formatDate } from "@/lib/utils";
import { formatSeconds, setLines, supersetLetters } from "@/lib/workouts";
import { siteConfig } from "@/site.config";

export const metadata = constructMetadata({
  title: "My current split",
  description: "The workout routines I'm training now, straight from the Hevy app.",
  path: "/workouts",
});

/** The current split, one section per routine. There's no page until the API has read one from Hevy. */
export default async function WorkoutsPage() {
  const { routines, syncedAt } = await getSplit();
  if (routines.length === 0) notFound();

  return (
    <Container className="py-16 md:py-24">
      <div className="mb-16 max-w-3xl">
        <h1 className="text-title mb-4 font-bold tracking-tight">My current split</h1>
        <p className="text-muted-foreground">
          The routines I&apos;m training now, straight from{" "}
          <a href={siteConfig.social.hevy} className="text-foreground underline underline-offset-4">
            my Hevy account
          </a>
          .
          {syncedAt && (
            <>
              {" "}
              Last synced <time dateTime={syncedAt}>{formatDate(syncedAt)}</time>.
            </>
          )}
        </p>
      </div>
      <div className="grid gap-x-12 gap-y-16 lg:grid-cols-2">
        {routines.map((routine) => (
          <RoutineSection key={routine.id} routine={routine} />
        ))}
      </div>
    </Container>
  );
}

function RoutineSection({ routine }: { routine: Split["routines"][number] }) {
  const letters = supersetLetters(routine.exercises);
  const headingId = `routine-${routine.id}`;
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className="text-heading mb-4 font-semibold">
        {routine.title}
      </h2>
      <table aria-labelledby={headingId} className="w-full border-collapse">
        <thead>
          <tr className="text-muted-foreground text-small border-border border-b text-left">
            <th scope="col" className="py-2 pr-4 font-normal">
              Exercise
            </th>
            <th scope="col" className="py-2 pr-4 font-normal">
              Sets
            </th>
            <th scope="col" className="py-2 text-right font-normal">
              Rest
            </th>
          </tr>
        </thead>
        <tbody>
          {routine.exercises.map((exercise, index) => (
            <tr key={index} className="border-border border-b">
              <th scope="row" className="py-3 pr-4 text-left align-top font-medium">
                {exercise.name}
                {letters[index] && (
                  <span className="text-muted-foreground text-small block font-normal">
                    Superset {letters[index]}
                  </span>
                )}
              </th>
              <td className="py-3 pr-4 align-top tabular-nums">
                {setLines(exercise.sets).map((line, lineIndex) => (
                  <span key={lineIndex} className="block">
                    {line}
                  </span>
                ))}
              </td>
              <td className="py-3 text-right align-top whitespace-nowrap tabular-nums">
                {exercise.restSeconds ? formatSeconds(exercise.restSeconds) : "–"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
