import Link from "next/link";
import { TrialEnded } from "@/components/trial-ended";
import { getViewer, listPrograms, listWorkouts } from "@/lib/queries";

export const metadata = { title: "Programs" };

export default async function ProgramsPage() {
  const viewer = await getViewer();
  if (!viewer) return null;
  if (viewer.blocked) return <TrialEnded email={viewer.email} />;
  const programs = await listPrograms();
  const workouts = await listWorkouts();

  return (
    <div className="grid gap-8">
      <div>
        <p className="text-xs uppercase tracking-[0.16em] text-primary">
          Library
        </p>
        <h1 className="mt-2 font-display text-4xl tracking-tight">Programs</h1>
        <p className="mt-2 max-w-xl text-muted-foreground">
          Strength Foundations is 12 weeks. Each phase lasts three weeks, and
          every workout is open.
        </p>
      </div>
      <ul className="grid gap-4">
        {programs.map((program) => {
          const days = workouts.filter((workout) => workout.programId === program.id);
          return (
            <li key={program.id}>
              <Link
                href={`/app/programs/${program.id}`}
                className="grid gap-3 border border-border bg-card p-5 hover:border-foreground"
              >
                <div className="flex items-baseline justify-between gap-4">
                  <h2 className="font-display text-3xl tracking-tight">
                    {program.title}
                  </h2>
                  <p className="text-sm text-muted-foreground">{program.days}</p>
                </div>
                <p className="max-w-2xl leading-7 text-muted-foreground">
                  {program.description}
                </p>
                <p className="text-sm">
                  {days.map((workout) => workout.title).join(" · ")}
                </p>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
