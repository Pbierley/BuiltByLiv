-- Record the dollar amount of each invite. New rows default to $99.
-- Run this in the Supabase SQL editor.

alter table public.invites
  add column if not exists amount_cents integer not null default 9900;

alter table public.invites
  drop constraint if exists invites_amount_cents_check;

alter table public.invites
  add constraint invites_amount_cents_check
  check (amount_cents >= 0 and amount_cents <= 10000000);

drop policy if exists invites_update on public.invites;
create policy invites_update on public.invites
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());
