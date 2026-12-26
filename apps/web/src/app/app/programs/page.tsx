import Link from "next/link";
import { TrialEnded } from "@/components/trial-ended";
import type { Phase, Workout } from "@/lib/content";
import { getViewer, listPhases, listPrograms, listWorkouts } from "@/lib/queries";

export const metadata = { title: "Programs" };

export default async function ProgramsPage() {
  const viewer = await getViewer();
  if (!viewer) return null;
  if (viewer.blocked) return <TrialEnded email={viewer.email} />;
  const [programs, workouts, phases] = await Promise.all([
    listPrograms(),
    listWorkouts(),
    listPhases(),
  ]);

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
          const programPhases = phases.filter((phase) => phase.programId === program.id);
          return (
            <li key={program.id} className="grid gap-4 border border-border bg-card p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-4">
                <h2 className="font-display text-3xl tracking-tight">
                  <Link href={`/app/programs/${program.id}`} className="hover:underline">
                    {program.title}
                  </Link>
                </h2>
                <p className="text-sm text-muted-foreground">{program.days}</p>
              </div>
              <p className="max-w-2xl leading-7 text-muted-foreground">
                {program.description}
              </p>
              <ProgramWorkouts workouts={days} phases={programPhases} />
              <Link
                href={`/app/programs/${program.id}`}
                className="w-fit text-sm text-primary underline-offset-4 hover:underline"
              >
                Open {program.title}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ProgramWorkouts({
  workouts,
  phases,
}: {
  workouts: Workout[];
  phases: Phase[];
}) {
  if (!workouts.length) {
    return <p className="text-sm text-muted-foreground">No workouts yet.</p>;
  }

  if (!phases.length) {
    return <WorkoutTable workouts={workouts} />;
  }

  const unassigned = workouts.filter((workout) => !workout.phaseId);
  return (
    <div className="grid gap-5">
      {phases.map((phase) => {
        const days = workouts.filter((workout) => workout.phaseId === phase.id);
        return (
          <section key={phase.id} className="grid gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-xs uppercase tracking-[0.16em] text-primary">{phase.title}</p>
              <p className="text-sm text-muted-foreground">
                Weeks {phase.startsWeek}–{phase.endsWeek}
              </p>
            </div>
            {days.length ? (
              <WorkoutTable workouts={days} />
            ) : (
              <p className="text-sm text-muted-foreground">No workouts in this phase yet.</p>
            )}
          </section>
        );
      })}
      {unassigned.length ? (
        <section className="grid gap-2">
          <p className="text-xs uppercase tracking-[0.16em] text-primary">Open workouts</p>
          <WorkoutTable workouts={unassigned} />
        </section>
      ) : null}
    </div>
  );
}

function WorkoutTable({ workouts }: { workouts: Workout[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-border text-xs uppercase tracking-[0.12em] text-muted-foreground">
            <th className="py-2 pr-3 font-medium">Workout</th>
            <th className="py-2 pr-3 font-medium">Focus</th>
            <th className="py-2 text-right font-medium">Exercises</th>
          </tr>
        </thead>
        <tbody>
          {workouts.map((workout) => (
            <tr key={workout.id} className="border-b border-border last:border-b-0">
              <td className="py-2 pr-3 align-top font-medium">
                <Link
                  href={`/app/workouts/${workout.id}`}
                  className="hover:underline"
                >
                  {workout.title}
                </Link>
              </td>
              <td className="py-2 pr-3 align-top text-muted-foreground">
                {focusLabel(workout.summary)}
              </td>
              <td className="py-2 text-right align-top tabular-nums">
                {workout.exercises.length}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function focusLabel(summary: string) {
  const text = summary.trim();
  if (!text || text === "Added by Liv.") return "—";
  return text;
}
