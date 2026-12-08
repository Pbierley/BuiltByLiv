-- Liv chooses which exercise demo and sample log appear on the landing page.
-- Run this in the Supabase SQL editor.

alter table public.payment_settings
  add column if not exists pinned_link_id text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'payment_settings_pinned_link_id_fkey'
  ) then
    alter table public.payment_settings
      add constraint payment_settings_pinned_link_id_fkey
      foreign key (pinned_link_id)
      references public.workout_exercises (id)
      on delete set null;
  end if;
end $$;

grant update (pinned_link_id) on public.payment_settings to authenticated;
