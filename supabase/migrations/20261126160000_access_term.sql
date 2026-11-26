-- Paid and invited access lasts 6 months. The end is stored on entitlements.current_period_end.
-- The 7-day trial is unchanged. Run this in the Supabase SQL editor.

alter table public.profiles
  add column if not exists sex text
  check (sex is null or sex in ('female', 'male'));

grant select (sex) on public.profiles to authenticated;
grant update (sex) on public.profiles to authenticated;

update public.entitlements as entitlement
set
  current_period_end = profile.created_at + interval '6 months',
  updated_at = now()
from public.profiles as profile
where profile.id = entitlement.user_id
  and entitlement.status in ('active', 'grace')
  and entitlement.current_period_end is null;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  chosen_name text;
  chosen_unit text;
  chosen_sex text;
  provider text;
  acknowledged timestamptz;
  invited boolean;
begin
  provider := coalesce(new.raw_app_meta_data ->> 'provider', 'email');
  invited := new.invited_at is not null;
  if provider = 'email'
     and not invited
     and coalesce(new.raw_user_meta_data ->> 'coaching_ack', '') <> 'yes' then
    raise exception 'Coaching acknowledgement is required';
  end if;
  if new.raw_user_meta_data ->> 'coaching_ack' = 'yes' then
    acknowledged := now();
  end if;

  chosen_name := left(
    regexp_replace(
      coalesce(nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1)),
      '[[:cntrl:]]',
      '',
      'g'
    ),
    80
  );
  if chosen_name = '' then
    chosen_name := 'Member';
  end if;

  chosen_unit := case
    when new.raw_user_meta_data ->> 'unit' = 'kg' then 'kg'
    else 'lb'
  end;

  chosen_sex := case
    when new.raw_user_meta_data ->> 'sex' in ('female', 'male')
      then new.raw_user_meta_data ->> 'sex'
    else null
  end;

  insert into public.profiles (id, email, display_name, unit, sex, role, coaching_acknowledged_at)
  values (new.id, coalesce(new.email, ''), chosen_name, chosen_unit, chosen_sex, 'member', acknowledged);

  if invited then
    insert into public.entitlements (user_id, status, provider, trial_end, current_period_end)
    values (new.id, 'active', null, null, now() + interval '6 months');
  else
    insert into public.entitlements (user_id, status, trial_end, current_period_end)
    values (new.id, 'trialing', now() + interval '7 days', now() + interval '7 days');
  end if;

  return new;
end;
$$;
