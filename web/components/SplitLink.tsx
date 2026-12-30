import Link from "next/link";
import { getSplit } from "@/lib/api";

/** Training's way in to /workouts, naming the split's routines. Renders nothing until there is a split. */
export async function SplitLink() {
  const { routines } = await getSplit();
  if (routines.length === 0) return null;

  return (
    <section aria-labelledby="split" className="border-foreground mb-16 border-t-2 pt-6">
      <h2 id="split" className="text-heading font-medium">
        <Link href="/workouts" className="underline-offset-4 hover:underline">
          My current split <span aria-hidden="true">→</span>
        </Link>
      </h2>
      <p className="text-muted-foreground mt-2">
        {routines.map((routine) => routine.title).join(" · ")}
      </p>
    </section>
  );
}
