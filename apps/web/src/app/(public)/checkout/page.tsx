import Link from "next/link";
import { Button } from "@/components/ui/button";
import { membership, venmo } from "@/lib/content";

export const metadata = { title: "Start trial" };

export default function CheckoutPage() {
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-10 px-5 py-16 lg:grid-cols-2">
      <section>
        <p className="text-xs uppercase tracking-[0.18em] text-primary">
          Free week
        </p>
        <h1 className="mt-3 font-display text-5xl tracking-tight">
          Start with email. Pay on Venmo after the week.
        </h1>
        <p className="mt-4 max-w-md leading-7 text-muted-foreground">
          The site does not charge a card. Create an account for{" "}
          {membership.trialDays} free days. After that, send ${membership.price}{" "}
          on Venmo and Liv turns access on for {membership.accessMonths} months.
        </p>
        <dl className="mt-8 grid gap-4 border border-border bg-card p-5 text-sm">
          <Row label="Today" value="Create an account, $0" />
          <Row
            label={`After ${membership.trialDays} days`}
            value={`$${membership.price} on Venmo`}
          />
          <Row label="Access after Liv invites you" value={`${membership.accessMonths} months`} />
          <Row label="Venmo" value={`@${venmo.username}`} />
        </dl>
      </section>

      <div className="grid content-start gap-4 border border-border bg-card p-5">
        <p className="text-sm leading-6 text-muted-foreground">
          In the Venmo note, write Built By Liv and the email on your account.
          Liv confirms the payment and sends an invite. Nothing on this site
          stores a card number.
        </p>
        <Button className="h-12" asChild>
          <Link href="/signup">Create an account</Link>
        </Button>
        <Button variant="outline" className="h-12" asChild>
          <Link href="/pay">Pay with Venmo</Link>
        </Button>
        <Link href="/terms" className="text-sm text-muted-foreground hover:text-foreground">
          Membership terms
        </Link>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 border-b border-border pb-3 last:border-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium sm:text-right">{value}</dd>
    </div>
  );
}
