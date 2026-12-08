import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { membership, venmo } from "@/lib/content";

const steps = [
  {
    number: "01",
    title: "Create an account",
    copy: `Name, email, and a password. The first ${membership.trialDays} days are free. Pick pounds or kilograms once.`,
  },
  {
    number: "02",
    title: "Open a workout",
    copy: "Watch the demo, follow Liv's sets, and log the weight, the reps, the time, or the distance.",
  },
  {
    number: "03",
    title: "Pay on Venmo",
    copy: `After the free week, send $${membership.price} to @${venmo.username}. In the note, write Built By Liv and the email on your account.`,
  },
  {
    number: "04",
    title: "Train for 6 months",
    copy: `Liv matches the note to your account and turns access on for ${membership.accessMonths} months. She can see finished workouts and leave a note. Weigh-ins stay private.`,
  },
];

const prices = [
  {
    label: "Today",
    value: "$0",
    detail: `${membership.trialDays} days. Every workout is open.`,
  },
  {
    label: "Then",
    value: `$${membership.price}`,
    detail: `One payment on Venmo to @${venmo.username}.`,
  },
  {
    label: "Access",
    value: `${membership.accessMonths} months`,
    detail: "Starts when Liv confirms the payment.",
  },
];

export default function HomePage() {
  return (
    <div>
      <section className="mx-auto grid w-full max-w-6xl items-end gap-10 px-5 py-16 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:py-24">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-primary">
            What this is
          </p>
          <h1 className="mt-4 max-w-xl font-display text-5xl leading-[0.95] tracking-tight text-balance sm:text-7xl">
            Liv&apos;s strength program, online.
          </h1>
          <p className="mt-6 max-w-lg text-lg leading-8 text-muted-foreground">
            She writes the workouts. You open the day, watch a demo of each
            exercise, and write down what you actually did. The first{" "}
            {membership.trialDays} days are free. After that, one $
            {membership.price} Venmo payment keeps access open for{" "}
            {membership.accessMonths} months.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Button className="h-12 px-5 sm:w-auto" asChild>
              <Link href="/signup">Start the {membership.trialDays}-day trial</Link>
            </Button>
            <Button variant="outline" className="h-12 bg-card px-5 sm:w-auto" asChild>
              <Link href="/login">I already have an account</Link>
            </Button>
          </div>
        </div>

        <article className="border border-border bg-card p-5 text-foreground sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">
              Example log
            </p>
            <Badge>Set 3 of 3</Badge>
          </div>
          <h2 className="mt-6 font-display text-4xl tracking-tight">
            Back squat
          </h2>
          <p className="mt-2 text-muted-foreground">Liv&apos;s plan · 3 × 8 · 2 min rest</p>
          <div className="mt-6 grid gap-2">
            <SetRow set="1" detail="135 lb × 8" done />
            <SetRow set="2" detail="145 lb × 8" done />
            <SetRow set="3" detail="Log this set" />
          </div>
        </article>
      </section>

      <section className="border-y border-border bg-card">
        <div className="mx-auto grid w-full max-w-6xl gap-8 px-5 py-12">
          <div className="max-w-2xl">
            <p className="text-xs uppercase tracking-[0.18em] text-primary">
              Pricing
            </p>
            <h2 className="mt-3 font-display text-4xl tracking-tight">
              ${membership.price} for {membership.accessMonths} months, after a free week.
            </h2>
            <p className="mt-3 leading-7 text-muted-foreground">
              Pay Liv on Venmo. This site does not charge a card, and there is
              no monthly renewal to cancel.
            </p>
          </div>
          <ul className="grid gap-px bg-border sm:grid-cols-3">
            {prices.map((price) => (
              <li key={price.label} className="bg-card p-5">
                <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">
                  {price.label}
                </p>
                <p className="mt-2 font-display text-4xl tracking-tight">{price.value}</p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{price.detail}</p>
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button className="h-12 px-5 sm:w-auto" asChild>
              <Link href="/signup">Start the free week</Link>
            </Button>
            <Button variant="outline" className="h-12 bg-background px-5 sm:w-auto" asChild>
              <Link href="/pay">Pay with Venmo</Link>
            </Button>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-5 py-16">
        <div className="max-w-2xl">
          <p className="text-xs uppercase tracking-[0.18em] text-primary">
            How it works
          </p>
          <h2 className="mt-3 font-display text-4xl tracking-tight">
            Four steps from signup to six months of training.
          </h2>
        </div>
        <ol className="mt-10 grid gap-8 md:grid-cols-2">
          {steps.map((step) => (
            <li key={step.number} className="grid gap-3 border border-border bg-card p-5">
              <p className="font-display text-3xl text-primary">{step.number}</p>
              <h3 className="font-display text-3xl tracking-tight">{step.title}</h3>
              <p className="leading-7 text-muted-foreground">{step.copy}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-t border-border">
        <div className="mx-auto grid w-full max-w-6xl gap-8 px-5 py-16 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-primary">
              On each workout
            </p>
            <h2 className="mt-3 font-display text-4xl tracking-tight">
              The demo, Liv&apos;s plan, and your numbers stay on one screen.
            </h2>
            <p className="mt-3 leading-7 text-muted-foreground">
              Strength Foundations runs 12 weeks, in phases of three. Every
              workout is open during the trial and after Liv confirms payment.
            </p>
          </div>
          <ul className="grid gap-px bg-border sm:grid-cols-3">
            <Info
              title="Video"
              copy="Play, pause, and scrub a demo of the movement before the set."
            />
            <Info
              title="Liv's plan"
              copy="Sets, target reps, time, or distance, plus rest and a note when the day needs one."
            />
            <Info
              title="Your log"
              copy="Write down what you did. Extra sets are allowed. Finished workouts show up for Liv."
            />
          </ul>
        </div>
      </section>

    </div>
  );
}

function SetRow({
  set,
  detail,
  done = false,
}: {
  set: string;
  detail: string;
  done?: boolean;
}) {
  return (
    <div className="flex items-center justify-between border border-border px-3 py-3 text-sm">
      <span className="text-muted-foreground">Set {set}</span>
      <span className={done ? "text-foreground" : "text-primary"}>{detail}</span>
    </div>
  );
}

function Info({ title, copy }: { title: string; copy: string }) {
  return (
    <li className="bg-background p-5">
      <h3 className="font-display text-2xl tracking-tight">{title}</h3>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy}</p>
    </li>
  );
}
