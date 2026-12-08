import { Suspense } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { membership, venmo } from "@/lib/content";
import { gobletDay, landingDay, type LandingFeature, type LandingSample, type PublicDay } from "@/lib/queries";
import { Input } from "@/components/ui/input";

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
    <Suspense fallback={<Landing day={gobletDay} />}>
      <LiveDay />
    </Suspense>
  );
}

async function LiveDay() {
  const day = await landingDay();
  return <Landing day={day} />;
}

function Landing({ day }: { day: PublicDay }) {
  const featured = day.featured;
  return (
    <div>
      <section className="mx-auto w-full max-w-6xl px-5 py-16 lg:py-20">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-primary">
            What this is
          </p>
          <h1 className="mt-4 max-w-3xl font-display text-5xl leading-[0.95] tracking-tight text-balance sm:text-6xl lg:text-7xl">
            Liv&apos;s strength program, online.
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-8 text-muted-foreground">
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

        <article
          className={`mt-12 border border-border bg-card p-5 text-foreground sm:p-6 lg:mt-16 lg:p-8 ${featured.hasVideo ? "lg:grid lg:grid-cols-[auto_minmax(0,1fr)] lg:items-start lg:gap-x-10" : ""}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 lg:col-start-2">
            <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">
              {day.title}
            </p>
            <Badge>{featured.prescription}</Badge>
          </div>
          {featured.hasVideo ? (
            <div className="mt-6 flex justify-center bg-black lg:col-start-1 lg:row-span-3 lg:row-start-1 lg:mt-0 lg:w-[15.75rem] lg:bg-transparent">
              <video
                key={featured.id}
                className="max-h-[36rem] w-auto max-w-full lg:h-[28rem] lg:w-[15.75rem] lg:max-w-none lg:object-contain"
                controls
                playsInline
                preload="metadata"
                src={`/api/videos/${featured.id}`}
              />
            </div>
          ) : null}
          <div className="mt-6 lg:col-start-2 lg:mt-5">
            <h2 className="font-display text-4xl tracking-tight">{featured.name}</h2>
            <p className="mt-2 text-muted-foreground">
              Liv&apos;s plan · {featured.prescription} · {featured.rest}
            </p>
            {featured.cue ? <p className="mt-4 text-sm">{featured.cue}</p> : null}
            {featured.coaching ? (
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{featured.coaching}</p>
            ) : null}
          </div>
          <div className="mt-6 lg:col-start-2 lg:mt-6">
            <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">
              Sample log
            </p>
            <ol className="mt-3 grid gap-4 xl:grid-cols-3">
              {featured.samples.map((sample, index) => (
                <li key={`${featured.id}-${index}`} className="grid gap-2">
                  <p className="text-sm text-muted-foreground">Set {index + 1}</p>
                  <SampleFields
                    feature={featured}
                    sample={sample}
                    open={index === featured.samples.length - 1}
                  />
                </li>
              ))}
            </ol>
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
        <div className="mx-auto w-full max-w-6xl px-5 py-16">
          <p className="text-xs uppercase tracking-[0.18em] text-primary">
            One of Liv&apos;s days
          </p>
          <h2 className="mt-3 font-display text-4xl tracking-tight">{day.title}</h2>
          <p className="mt-3 max-w-2xl leading-7 text-muted-foreground">{day.summary}</p>
          <ol className="mt-8 divide-y divide-border border border-border bg-card">
            {day.exercises.map((exercise, index) => (
              <li
                key={exercise.name}
                className={`flex flex-col gap-1 px-4 py-4 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6 ${exercise.name === featured.name ? "bg-accent" : ""}`}
              >
                <div className="min-w-0">
                  <p className="font-medium">
                    {String(index + 1).padStart(2, "0")} {exercise.name}
                  </p>
                  {exercise.cue ? (
                    <p className="text-sm text-muted-foreground">{exercise.cue}</p>
                  ) : null}
                </div>
                <p className="shrink-0 text-sm text-muted-foreground">
                  {exercise.prescription} · {exercise.rest}
                </p>
              </li>
            ))}
          </ol>
        </div>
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

function SampleFields({
  feature,
  sample,
  open,
}: {
  feature: LandingFeature;
  sample: LandingSample;
  open: boolean;
}) {
  if (feature.trackingType === "duration") {
    return (
      <SampleInput label="Seconds" value={sample.seconds} open={open} wide />
    );
  }
  if (feature.trackingType === "distance") {
    return <SampleInput label="Meters" value={sample.meters} open={open} wide />;
  }
  return (
    <div className="grid grid-cols-2 gap-3">
      {feature.trackingType === "weight_reps" ? (
        <SampleInput label="lb" value={sample.weight} open={open} />
      ) : null}
      <SampleInput
        label="Reps"
        value={sample.reps}
        open={open}
        wide={feature.trackingType === "reps"}
      />
    </div>
  );
}

function SampleInput({
  label,
  value,
  open,
  wide = false,
}: {
  label: string;
  value: string;
  open: boolean;
  wide?: boolean;
}) {
  return (
    <label className={`grid gap-1 text-xs text-muted-foreground ${wide ? "col-span-2" : ""}`}>
      {label}
      <Input
        readOnly
        tabIndex={-1}
        className="h-11 text-base"
        defaultValue={value}
        placeholder={open ? "Log this set" : undefined}
        aria-label={open ? `${label}, still open` : label}
      />
    </label>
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
