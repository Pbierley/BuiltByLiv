-- Expenses for the admin finances page. Run this in the Supabase SQL editor.
-- Until the tables exist, the app stores the same records in private storage.

create table if not exists public.expense_rules (
  id text primary key check (id ~ '^[a-z0-9-]{1,64}$'),
  name text not null check (char_length(name) between 1 and 80),
  amount_cents integer not null check (amount_cents >= 0 and amount_cents <= 10000000),
  day_of_month integer not null check (day_of_month between 1 and 28),
  starts_on date not null,
  active boolean not null default true
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  amount_cents integer not null check (amount_cents >= 0 and amount_cents <= 10000000),
  spent_on date not null,
  created_at timestamptz not null default now()
);

create index if not exists expenses_spent_on_idx
  on public.expenses (spent_on desc);

alter table public.expense_rules enable row level security;
alter table public.expenses enable row level security;

revoke all on public.expense_rules from anon, authenticated;
revoke all on public.expenses from anon, authenticated;

grant select, insert, update, delete on public.expense_rules to authenticated;
grant select, insert, update, delete on public.expenses to authenticated;
grant all on public.expense_rules to service_role;
grant all on public.expenses to service_role;

drop policy if exists expense_rules_admin on public.expense_rules;
create policy expense_rules_admin on public.expense_rules
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists expenses_admin on public.expenses;
create policy expenses_admin on public.expenses
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

insert into public.expense_rules (id, name, amount_cents, day_of_month, starts_on)
values ('supabase', 'Supabase', 2665, 26, '2026-12-26')
on conflict (id) do nothing;
