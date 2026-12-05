import { membership } from "@/lib/content";

export const metadata = { title: "Terms" };

export default function TermsPage() {
  return (
    <article className="mx-auto grid w-full max-w-2xl gap-4 px-5 py-16 leading-7">
      <h1 className="font-display text-5xl tracking-tight">Terms</h1>
      <p>
        Email signup includes {membership.trialDays} free days. After that, the
        membership is ${membership.price} on Venmo. In the payment note, write
        Built By Liv and the email on the account. Liv confirms the payment and
        access lasts {membership.accessMonths} months. This site does not charge
        a card.
      </p>
      <p>
        The website does not bill a card, an App Store, or Google Play. An
        account that already has an active membership can sign in here.
      </p>
      <p>
        Training content is coaching, not medical care. You are responsible for
        training within your own limits.
      </p>
    </article>
  );
}
