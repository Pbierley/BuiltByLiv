"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { membership } from "@/lib/content";
import { updateSaleAmount } from "@/lib/actions";
import type { InviteRecord } from "@/lib/queries";

export function AdminFinances({ sales }: { sales: InviteRecord[] }) {
  const total = sales.reduce((sum, sale) => sum + sale.amount, 0);

  return (
    <div className="grid max-w-3xl gap-8">
      <div>
        <h2 className="font-display text-3xl tracking-tight">Finances</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Each invite is a sale. New ones start at ${membership.price}. Change the
          amount when someone paid a different price.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <article className="border border-border bg-card p-5">
          <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">Sales</p>
          <p className="mt-2 font-display text-5xl tracking-tight">{sales.length}</p>
        </article>
        <article className="border border-border bg-card p-5">
          <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">Total</p>
          <p className="mt-2 font-display text-5xl tracking-tight">{money(total)}</p>
        </article>
      </div>
      {sales.length ? (
        <ul className="divide-y divide-border border border-border bg-card">
          {sales.map((sale) => (
            <SaleRow key={sale.email} sale={sale} />
          ))}
        </ul>
      ) : (
        <p className="border border-border bg-card px-4 py-4 text-sm text-muted-foreground">
          No sales yet. Sending an invite adds the member here at ${membership.price}.
        </p>
      )}
    </div>
  );
}

function SaleRow({ sale }: { sale: InviteRecord }) {
  const router = useRouter();
  const [amount, setAmount] = useState(amountInput(sale.amount));
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  return (
    <li className="grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="min-w-0">
        <p className="font-medium">{sale.name}</p>
        <p className="truncate text-sm text-muted-foreground">
          {sale.email} · {sale.invitedAt}
        </p>
      </div>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={async (event) => {
          event.preventDefault();
          const value = Number(amount);
          if (!amount.trim() || !Number.isFinite(value)) {
            setError("Enter a dollar amount.");
            setSaved(false);
            return;
          }
          setSaving(true);
          setSaved(false);
          const result = await updateSaleAmount(sale.email, value);
          setSaving(false);
          setError(result.error ?? "");
          setSaved(!result.error);
          if (!result.error) router.refresh();
        }}
      >
        <label className="sr-only" htmlFor={`amount-${sale.email}`}>
          Amount for {sale.name}
        </label>
        <span className="text-sm text-muted-foreground">$</span>
        <Input
          id={`amount-${sale.email}`}
          className="h-10 w-24"
          inputMode="decimal"
          value={amount}
          onChange={(event) => {
            setAmount(event.target.value);
            setSaved(false);
          }}
        />
        <Button className="h-10" type="submit" disabled={saving}>
          {saving ? "Saving" : "Save"}
        </Button>
        {saved ? <span className="text-sm text-muted-foreground">Saved.</span> : null}
        {error ? <span className="text-sm text-destructive">{error}</span> : null}
      </form>
    </li>
  );
}

function amountInput(amount: number) {
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
}

function money(amount: number) {
  return amount.toLocaleString("en-US", { style: "currency", currency: "USD" });
}
