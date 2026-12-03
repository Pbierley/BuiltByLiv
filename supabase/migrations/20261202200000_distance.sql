-- Let a set be tracked by distance, in meters, as well as reps or time.
-- Run this in the Supabase SQL editor.

do $$
declare
  constraint_name text;
  table_name text;
begin
  foreach table_name in array array['workout_exercises', 'session_sets', 'circuit_movements']
  loop
    for constraint_name in
      select con.conname
      from pg_constraint con
      join pg_class rel on rel.oid = con.conrelid
      join pg_namespace nsp on nsp.oid = rel.relnamespace
      where nsp.nspname = 'public'
        and rel.relname = table_name
        and con.contype = 'c'
        and pg_get_constraintdef(con.oid) ilike '%tracking_type%'
    loop
      execute format('alter table public.%I drop constraint %I', table_name, constraint_name);
    end loop;
  end loop;
end $$;

alter table public.workout_exercises
  add constraint workout_exercises_tracking_type_check
  check (tracking_type in ('weight_reps', 'reps', 'duration', 'distance'));

alter table public.session_sets
  add constraint session_sets_tracking_type_check
  check (tracking_type in ('weight_reps', 'reps', 'duration', 'distance'));

alter table public.circuit_movements
  add constraint circuit_movements_tracking_type_check
  check (tracking_type in ('weight_reps', 'reps', 'duration', 'distance'));

alter table public.workout_exercises
  add column if not exists target_distance_meters numeric(8, 1);

alter table public.workout_exercises
  drop constraint if exists workout_exercises_target_distance_meters_check;

alter table public.workout_exercises
  add constraint workout_exercises_target_distance_meters_check
  check (
    target_distance_meters is null
    or (target_distance_meters > 0 and target_distance_meters <= 100000)
  );

alter table public.circuit_movements
  add column if not exists target_distance_meters numeric(8, 1);

alter table public.circuit_movements
  drop constraint if exists circuit_movements_target_distance_meters_check;

alter table public.circuit_movements
  add constraint circuit_movements_target_distance_meters_check
  check (
    target_distance_meters is null
    or (target_distance_meters > 0 and target_distance_meters <= 100000)
  );

alter table public.session_sets
  add column if not exists distance_meters numeric(8, 1);

alter table public.session_sets
  drop constraint if exists session_sets_distance_meters_check;

alter table public.session_sets
  add constraint session_sets_distance_meters_check
  check (
    distance_meters is null
    or (distance_meters >= 0 and distance_meters <= 100000)
  );
