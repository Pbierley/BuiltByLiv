"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/field";
import { membership } from "@/lib/content";
import {
  addExpense,
  deleteExpense,
  updateRecurringExpense,
  updateSaleAmount,
} from "@/lib/actions";
import type { ExpenseBook, InviteRecord, RecurringExpense } from "@/lib/queries";

export function AdminFinances({
  sales,
  expenses,
}: {
  sales: InviteRecord[];
  expenses: ExpenseBook;
}) {
  const [view, setView] = useState<"sales" | "expenses">("sales");
  const salesTotal = sales.reduce((sum, sale) => sum + sale.amount, 0);
  const expenseTotal = expenses.charges.reduce((sum, charge) => sum + charge.amount, 0);

  return (
    <div className="grid max-w-3xl gap-8">
      <div>
        <h2 className="font-display text-3xl tracking-tight">Finances</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Each invite is a sale. New ones start at ${membership.price}. Change the
          amount when someone paid a different price.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <article className="border border-border bg-card p-5">
          <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">Sales</p>
          <p className="mt-2 font-display text-4xl tracking-tight">{money(salesTotal)}</p>
        </article>
        <article className="border border-border bg-card p-5">
          <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">Expenses</p>
          <p className="mt-2 font-display text-4xl tracking-tight">{money(expenseTotal)}</p>
        </article>
        <article className="border border-border bg-card p-5">
          <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">Net</p>
          <p className="mt-2 font-display text-4xl tracking-tight">{money(salesTotal - expenseTotal)}</p>
        </article>
      </div>
      <div className="flex gap-2" role="tablist" aria-label="Finance pages">
        <Button
          type="button"
          variant={view === "sales" ? "default" : "outline"}
          className="h-10"
          onClick={() => setView("sales")}
        >
          Sales
        </Button>
        <Button
          type="button"
          variant={view === "expenses" ? "default" : "outline"}
          className="h-10"
          onClick={() => setView("expenses")}
        >
          Expenses
        </Button>
      </div>
      {view === "sales" ? <SalesList sales={sales} /> : <ExpensesPage expenses={expenses} />}
    </div>
  );
}

function SalesList({ sales }: { sales: InviteRecord[] }) {
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        {sales.length} {sales.length === 1 ? "sale" : "sales"}
      </p>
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

function ExpensesPage({ expenses }: { expenses: ExpenseBook }) {
  return (
    <div className="grid gap-6">
      <div>
        <h3 className="font-display text-2xl tracking-tight">Expenses</h3>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Supabase charges $26.65 on the 26th of every month. Add any other cost
          with a name, amount, and date.
        </p>
      </div>
      <section className="grid gap-3">
        <p className="text-xs uppercase tracking-[0.16em] text-primary">Monthly</p>
        {expenses.recurring.map((rule) => (
          <RecurringRow key={rule.id} rule={rule} />
        ))}
      </section>
      <AddExpense />
      <section className="grid gap-3">
        <p className="text-xs uppercase tracking-[0.16em] text-primary">Charges</p>
        {expenses.charges.length ? (
          <ul className="divide-y divide-border border border-border bg-card">
            {expenses.charges.map((charge) => (
              <ChargeRow key={charge.id} charge={charge} />
            ))}
          </ul>
        ) : (
          <p className="border border-border bg-card px-4 py-4 text-sm text-muted-foreground">
            No charges yet.
          </p>
        )}
      </section>
    </div>
  );
}

function RecurringRow({ rule }: { rule: RecurringExpense }) {
  const router = useRouter();
  const [amount, setAmount] = useState(amountInput(rule.amount));
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  return (
    <form
      className="grid gap-3 border border-border bg-card p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
      onSubmit={async (event) => {
        event.preventDefault();
        const value = Number(amount);
        if (!amount.trim() || !Number.isFinite(value) || value <= 0) {
          setError("Enter a dollar amount.");
          setSaved(false);
          return;
        }
        setSaving(true);
        setSaved(false);
        const result = await updateRecurringExpense(rule.id, value);
        setSaving(false);
        setError(result.error ?? "");
        setSaved(!result.error);
        if (!result.error) router.refresh();
      }}
    >
      <div>
        <p className="font-medium">{rule.name}</p>
        <p className="text-sm text-muted-foreground">
          {money(rule.amount)} on the {ordinal(rule.dayOfMonth)} of every month
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`recurring-${rule.id}`}>
          Amount for {rule.name}
        </label>
        <span className="text-sm text-muted-foreground">$</span>
        <Input
          id={`recurring-${rule.id}`}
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
      </div>
    </form>
  );
}

function AddExpense() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [spentOn, setSpentOn] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  return (
    <form
      className="grid gap-4 border border-border bg-card p-4 sm:p-5"
      onSubmit={async (event) => {
        event.preventDefault();
        const value = Number(amount);
        if (!name.trim() || !Number.isFinite(value) || value <= 0 || !spentOn) {
          setError("Add a name, a dollar amount, and a date.");
          return;
        }
        setSaving(true);
        const result = await addExpense({ name, amount: value, spentOn });
        setSaving(false);
        setError(result.error ?? "");
        if (!result.error) {
          setName("");
          setAmount("");
          setSpentOn("");
          router.refresh();
        }
      }}
    >
      <p className="text-sm font-medium">Add an expense</p>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Name" htmlFor="expense-name">
          <Input
            id="expense-name"
            className="h-11"
            value={name}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label="Amount" htmlFor="expense-amount">
          <Input
            id="expense-amount"
            className="h-11"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </Field>
        <Field label="Date" htmlFor="expense-date">
          <Input
            id="expense-date"
            className="h-11"
            type="date"
            value={spentOn}
            onChange={(event) => setSpentOn(event.target.value)}
          />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button className="h-11" type="submit" disabled={saving}>
          {saving ? "Saving" : "Add expense"}
        </Button>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
      </div>
    </form>
  );
}

function ChargeRow({
  charge,
}: {
  charge: ExpenseBook["charges"][number];
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  return (
    <li className="grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div>
        <p className="font-medium">{charge.name}</p>
        <p className="text-sm text-muted-foreground">
          {charge.spentOnLabel}
          {charge.recurring ? " · Monthly" : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <p className="font-medium">{money(charge.amount)}</p>
        {charge.recurring ? null : (
          <Button
            type="button"
            variant="outline"
            className="h-10"
            disabled={pending}
            onClick={() => {
              setPending(true);
              void deleteExpense(charge.id).then((result) => {
                setPending(false);
                setError(result.error ?? "");
                if (!result.error) router.refresh();
              });
            }}
          >
            {pending ? "Deleting" : "Delete"}
          </Button>
        )}
        {error ? <span className="text-sm text-destructive">{error}</span> : null}
      </div>
    </li>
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

function ordinal(day: number) {
  const teen = day % 100;
  if (teen >= 11 && teen <= 13) return `${day}th`;
  if (day % 10 === 1) return `${day}st`;
  if (day % 10 === 2) return `${day}nd`;
  if (day % 10 === 3) return `${day}rd`;
  return `${day}th`;
}
