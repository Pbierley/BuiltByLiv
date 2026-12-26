"use client";

import { useState } from "react";
import Link from "next/link";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { AdminEditor } from "@/components/admin-editor";
import { AdminFinances } from "@/components/admin-finances";
import { AdminInvites } from "@/components/admin-invites";
import { ClientMessages, type Thread } from "@/components/client-messages";
import type { ExpenseBook, InviteRecord } from "@/lib/queries";
import type { Phase, Workout } from "@/lib/content";

type Section = "workouts" | "clients" | "invites" | "finances";

export function AdminStudio({
  programs,
  workouts,
  threads,
  phases,
  username,
  qrUrl,
  invites,
  expenses,
  sex,
  pinnedExerciseId,
}: {
  programs: { id: string; title: string }[];
  workouts: Workout[];
  threads: Thread[];
  phases: Phase[];
  username: string | null;
  qrUrl: string | null;
  invites: InviteRecord[];
  expenses: ExpenseBook;
  sex: "female" | "male" | null;
  pinnedExerciseId: string;
}) {
  const [section, setSection] = useState<Section>("workouts");
  const [waiting, setWaiting] = useState(
    threads.filter((thread) => thread.messages.at(-1)?.from === "client").length,
  );

  return (
    <div className={cn("min-h-full flex-1 bg-background", sex === "male" && "theme-blue")}>
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
          <div>
            <p className="text-xs uppercase tracking-[0.16em] text-primary">
              Liv
            </p>
            <p className="font-display text-2xl tracking-tight">Admin</p>
          </div>
          <div className="flex gap-2" role="tablist" aria-label="Admin sections">
            <Tab
              pressed={section === "workouts"}
              onClick={() => setSection("workouts")}
            >
              Workouts
            </Tab>
            <Tab
              pressed={section === "clients"}
              onClick={() => setSection("clients")}
            >
              Clients{waiting > 0 ? ` (${waiting})` : ""}
            </Tab>
            <Tab
              pressed={section === "invites"}
              onClick={() => setSection("invites")}
            >
              Invites
            </Tab>
            <Tab
              pressed={section === "finances"}
              onClick={() => setSection("finances")}
            >
              Finances
            </Tab>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" className="h-10 bg-background" asChild>
              <Link href="/app">Open the app</Link>
            </Button>
            <Link href="/" className="text-sm text-muted-foreground hover:text-foreground">
              Landing page
            </Link>
          </div>
        </div>
      </header>
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-5 sm:py-8">
        <div className={section === "workouts" ? undefined : "hidden"}>
          <AdminEditor
            key={[...workouts].map((workout) => workout.id).sort().join()}
            programs={programs}
            workouts={workouts}
            phases={phases}
            pinnedExerciseId={pinnedExerciseId}
          />
        </div>
        <div className={section === "clients" ? undefined : "hidden"}>
          <ClientMessages threads={threads} onWaitingChange={setWaiting} />
        </div>
        <div className={section === "invites" ? undefined : "hidden"}>
          <AdminInvites username={username} qrUrl={qrUrl} invites={invites} />
        </div>
        <div className={section === "finances" ? undefined : "hidden"}>
          <AdminFinances sales={invites} expenses={expenses} />
        </div>
      </div>
    </div>
  );
}

function Tab({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={pressed}
      onClick={onClick}
      className={cn(
        "h-10 border px-3 text-sm",
        pressed
          ? "border-foreground bg-foreground text-background"
          : "border-border bg-card",
      )}
    >
      {children}
    </button>
  );
}
