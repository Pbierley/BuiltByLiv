-- Admins can log workouts even when their original trial date has passed.
-- The app already treats an admin as open. This makes the database agree.
-- Run this in the Supabase SQL editor.

create or replace function public.is_entitled(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = uid
      and role = 'admin'
  )
  or exists (
    select 1
    from public.entitlements
    where user_id = uid
      and status in ('trialing', 'active', 'grace')
      and (current_period_end is null or current_period_end > now())
  );
$$;
