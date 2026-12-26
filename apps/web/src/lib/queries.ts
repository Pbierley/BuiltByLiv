import "server-only";

import { formatCalendarDate } from "@/lib/dates";
import { formatDuration, formatMeters, membership, restLabel, type Exercise, type LoggedSet, type Phase, type Program, type TrackingType, type Workout, type CircuitMovement } from "@/lib/content";
import { fromKilograms } from "@/lib/units";
import { ConfigError, createServiceClient, createSupabase } from "@/lib/supabase/server";
import { programProgress } from "@/lib/phases";

export type Viewer = {
  id: string;
  email: string;
  name: string;
  unit: "lb" | "kg";
  role: "member" | "admin";
  acknowledged: boolean;
  status: "trialing" | "active" | "grace" | "expired";
  blocked: boolean;
  trialDaysLeft: number;
  statusLabel: string;
  startedAt: string | null;
  programWeek: number;
  currentPhase: number;
  sex: "female" | "male" | null;
};

type ExerciseRow = {
  id: string;
  name: string;
  coaching: string;
  video_path: string | null;
  published: boolean;
};

type CircuitRow = {
  position: number;
  name: string;
  tracking_type: TrackingType;
  target_reps: number | null;
  target_reps_label: string | null;
  target_duration_seconds: number | null;
  target_distance_meters?: number | null;
};

type LinkRow = {
  id: string;
  position: number;
  cue: string | null;
  tracking_type: TrackingType;
  sets: number;
  target_reps: number | null;
  target_reps_label: string | null;
  target_duration_seconds: number | null;
  target_distance_meters?: number | null;
  rest_seconds: number;
  exercises: ExerciseRow | ExerciseRow[];
  circuit_movements?: CircuitRow[] | null;
};

type PhaseEmbed = {
  id: string;
  title: string;
  position: number;
  starts_week: number;
  ends_week: number;
};

type WorkoutRow = {
  id: string;
  program_id: string;
  title: string;
  summary: string;
  warmup?: string | null;
  published: boolean;
  position: number;
  phase_id?: string | null;
  phases?: PhaseEmbed | PhaseEmbed[] | null;
  workout_exercises: LinkRow[];
};

type ProfileRow = {
  id: string;
  email: string;
  display_name: string;
  unit: "lb" | "kg";
  role: "member" | "admin";
  sex?: string | null;
  coaching_acknowledged_at: string | null;
  created_at: string;
};

export async function getViewer(): Promise<Viewer | null> {
  const supabase = await createSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const columns = [
    "id, email, display_name, unit, role, sex, coaching_acknowledged_at, created_at",
    "id, email, display_name, unit, role, coaching_acknowledged_at, created_at",
  ];
  let profile: ProfileRow | null = null;
  for (const column of columns) {
    const result = await supabase.from("profiles").select(column).eq("id", user.id).maybeSingle();
    if (!result.error) {
      profile = result.data as unknown as ProfileRow | null;
      break;
    }
    if (!schemaMentions(result.error, "sex")) throw result.error;
  }
  if (!profile) return null;

  const { data: entitlement } = await supabase
    .from("entitlements")
    .select("status, trial_end, current_period_end")
    .eq("user_id", user.id)
    .maybeSingle();

  const storedStatus = entitlement?.status ?? "expired";
  const endsAt =
    entitlement?.current_period_end ??
    (storedStatus === "trialing" ? entitlement?.trial_end ?? null : null);
  const blocked = !membershipOpen(profile.role, storedStatus, endsAt);
  const status = blocked ? "expired" : storedStatus;
  const trialDaysLeft = daysUntil(endsAt);
  const statusLabel = blocked
    ? "Membership ended"
    : status === "trialing"
      ? `Trial · ${trialDaysLeft} days left`
      : status === "active"
        ? endsAt
          ? `Member · through ${formatCalendarDate(endsAt)}`
          : "Member"
        : status === "grace"
          ? "Payment due"
          : "Membership ended";
  const progress = programProgress(profile.created_at);

  return {
    id: profile.id,
    email: profile.email,
    name: profile.display_name,
    unit: profile.unit,
    role: profile.role,
    acknowledged: Boolean(profile.coaching_acknowledged_at),
    status,
    blocked,
    trialDaysLeft,
    statusLabel,
    startedAt: profile.created_at ?? null,
    programWeek: progress.week,
    currentPhase: progress.phase,
    sex: readSex(profile.sex) ?? readSex(user.user_metadata?.sex),
  };
}

export async function listPrograms(): Promise<Program[]> {
  const supabase = await createSupabase();
  const { data, error } = await supabase
    .from("programs")
    .select("id, title, description, workouts(id)")
    .order("position");
  if (error) throw error;
  return (data ?? []).map((program) => {
    const count = Array.isArray(program.workouts) ? program.workouts.length : 0;
    return {
      id: program.id,
      title: program.title,
      description: program.description,
      days: `${count} ${count === 1 ? "workout" : "workouts"}`,
    };
  });
}

export async function listWorkouts(programId?: string): Promise<Workout[]> {
  const supabase = await createSupabase();
  const { data, error } = await selectWorkouts(supabase, { programId });
  if (error) throw error;
  return ((data ?? []) as unknown as WorkoutRow[]).map((row) => toWorkout(row, []));
}

export async function getWorkoutForViewer(workoutId: string, viewer: Viewer) {
  const supabase = await createSupabase();
  const { data, error } = await selectWorkouts(supabase, { workoutId });
  if (error) throw error;
  if (!data) return null;

  const session = (await loadOpenSession(supabase, viewer.id, workoutId)) as {
    session_sets?: {
      workout_exercise_id: string;
      set_index: number;
      movement_position?: number | null;
      reps: number | null;
      weight_kg: number | null;
      duration_seconds: number | null;
      distance_meters?: number | null;
      skipped: boolean;
    }[];
  } | null;

  const logged = setsByExercise(session?.session_sets, viewer.unit);
  const previousSession = (await loadPreviousSession(supabase, viewer.id, workoutId)) as {
    session_sets?: SessionSetRow[];
  } | null;
  const previous = setsByExercise(previousSession?.session_sets, viewer.unit);

  return toWorkout(data as unknown as WorkoutRow, [...logged.entries()], [...previous.entries()]);
}

export async function listWeighIns(viewer: Viewer) {
  const supabase = await createSupabase();
  const { data, error } = await supabase
    .from("body_weight_entries")
    .select("id, weighed_on, weight_kg")
    .eq("user_id", viewer.id)
    .order("weighed_on", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: row.id,
    date: formatCalendarDate(row.weighed_on),
    isoDate: row.weighed_on as string,
    weight: fromKilograms(Number(row.weight_kg), viewer.unit),
  }));
}

export type ProgressPoint = {
  at: string;
  label: string;
  value: number;
};

export type ExerciseProgress = {
  id: string;
  name: string;
  weight: ProgressPoint[];
  reps: ProgressPoint[];
  volume: ProgressPoint[];
  duration: ProgressPoint[];
  distance: ProgressPoint[];
};

export async function listExerciseProgress(viewer: Viewer): Promise<ExerciseProgress[]> {
  const supabase = await createSupabase();
  const progressColumns = [
    "id, started_at, completed_at, session_sets(set_index, movement_position, reps, weight_kg, duration_seconds, distance_meters, skipped, workout_exercises(exercises(name), circuit_movements(position, name)))",
    "id, started_at, completed_at, session_sets(set_index, movement_position, reps, weight_kg, duration_seconds, skipped, workout_exercises(exercises(name), circuit_movements(position, name)))",
    "id, started_at, completed_at, session_sets(set_index, reps, weight_kg, duration_seconds, skipped, workout_exercises(exercises(name)))",
  ];
  type ProgressSession = {
    started_at: string | null;
    completed_at: string | null;
    session_sets?: {
      skipped: boolean;
      movement_position?: number | null;
      reps: number | null;
      weight_kg: number | null;
      duration_seconds: number | null;
      distance_meters?: number | string | null;
      workout_exercises?: {
        exercises?: { name: string } | { name: string }[] | null;
        circuit_movements?: { position: number; name: string }[] | null;
      } | {
        exercises?: { name: string } | { name: string }[] | null;
        circuit_movements?: { position: number; name: string }[] | null;
      }[] | null;
    }[];
  };
  let data: ProgressSession[] | null = null;
  for (const columns of progressColumns) {
    try {
      data = (await loadProgressRows(supabase, viewer.id, columns)) as unknown as ProgressSession[];
      break;
    } catch (error) {
      const detail = error as { message?: string; details?: string | null };
      if (!schemaMentions(detail, "movement_position") && !schemaMentions(detail, "circuit_movements") && !schemaMentions(detail, "distance_meters")) {
        throw error;
      }
    }
  }
  if (!data) return [];

  const groups = new Map<string, ExerciseProgress & { latest: string }>();
  for (const session of data ?? []) {
    const at = session.completed_at ?? session.started_at;
    if (!at) continue;
    const logged = new Map<
      string,
      {
        name: string;
        weight: number | null;
        reps: number;
        volume: number;
        duration: number;
        distance: number;
        sawReps: boolean;
        sawVolume: boolean;
        sawDuration: boolean;
        sawDistance: boolean;
      }
    >();
    for (const set of session.session_sets ?? []) {
      if (set.skipped) continue;
      const link = first(set.workout_exercises);
      const exercise = first(link?.exercises ?? null);
      const movementName = circuitMovementName(link?.circuit_movements, set.movement_position);
      const name = movementName || exercise?.name?.trim() || "Exercise";
      const id = name.toLowerCase();
      const bucket = logged.get(id) ?? {
        name,
        weight: null,
        reps: 0,
        volume: 0,
        duration: 0,
        distance: 0,
        sawReps: false,
        sawVolume: false,
        sawDuration: false,
        sawDistance: false,
      };
      if (set.weight_kg != null) {
        const weight = fromKilograms(Number(set.weight_kg), viewer.unit);
        bucket.weight = bucket.weight == null ? weight : Math.max(bucket.weight, weight);
      }
      if (set.reps != null) {
        bucket.reps += set.reps;
        bucket.sawReps = true;
      }
      if (set.weight_kg != null && set.reps != null) {
        const weight = fromKilograms(Number(set.weight_kg), viewer.unit);
        bucket.volume += weight * set.reps;
        bucket.sawVolume = true;
      }
      if (set.duration_seconds != null) {
        bucket.duration += set.duration_seconds;
        bucket.sawDuration = true;
      }
      if (set.distance_meters != null) {
        bucket.distance += Number(set.distance_meters);
        bucket.sawDistance = true;
      }
      logged.set(id, bucket);
    }

    for (const [id, bucket] of logged) {
      const series = groups.get(id) ?? {
        id,
        name: bucket.name,
        weight: [] as ProgressPoint[],
        reps: [] as ProgressPoint[],
        volume: [] as ProgressPoint[],
        duration: [] as ProgressPoint[],
        distance: [] as ProgressPoint[],
        latest: at,
      };
      const point = { at, label: formatCalendarDate(at) };
      if (bucket.weight != null) series.weight.push({ ...point, value: bucket.weight });
      if (bucket.sawReps) series.reps.push({ ...point, value: bucket.reps });
      if (bucket.sawVolume) series.volume.push({ ...point, value: Math.round(bucket.volume) });
      if (bucket.sawDuration) series.duration.push({ ...point, value: bucket.duration });
      if (bucket.sawDistance) series.distance.push({ ...point, value: bucket.distance });
      series.name = bucket.name;
      series.latest = at;
      groups.set(id, series);
    }
  }

  return [...groups.values()]
    .filter(
      (series) =>
        series.weight.length || series.reps.length || series.volume.length || series.duration.length || series.distance.length,
    )
    .sort((a, b) => (a.latest < b.latest ? 1 : -1))
    .map(({ latest: _latest, ...series }) => series);
}

export async function listHistory(viewer: Viewer) {
  const supabase = await createSupabase();
  const withDistance = await supabase
    .from("workout_sessions")
    .select(
      "id, workout_id, title_snapshot, completed_at, session_sets(set_index, reps, weight_kg, duration_seconds, distance_meters, skipped, workout_exercises(exercises(name)))",
    )
    .eq("user_id", viewer.id)
    .not("completed_at", "is", null)
    .order("completed_at", { ascending: false });
  const history = withDistance.error && schemaMentions(withDistance.error, "distance_meters")
    ? await supabase
        .from("workout_sessions")
        .select(
          "id, workout_id, title_snapshot, completed_at, session_sets(set_index, reps, weight_kg, duration_seconds, skipped, workout_exercises(exercises(name)))",
        )
        .eq("user_id", viewer.id)
        .not("completed_at", "is", null)
        .order("completed_at", { ascending: false })
    : withDistance;
  if (history.error) throw history.error;

  return (history.data ?? []).map((session) => ({
    id: session.id,
    workoutId: session.workout_id,
    title: session.title_snapshot,
    date: formatCalendarDate(session.completed_at ?? ""),
    detail: describeSets(session.session_sets ?? [], viewer.unit),
  }));
}

export type ClientSet = {
  exercise: string;
  set: number;
  weight: string;
  reps: string;
  time: string;
  distance: string;
  skipped: boolean;
};

export type ClientWorkout = {
  id: string;
  title: string;
  date: string;
  state: "finished" | "in progress";
  sets: ClientSet[];
};

export type Thread = {
  id: string;
  name: string;
  email: string;
  status: "Trial" | "Member";
  workouts: ClientWorkout[];
  messages: { id: string; from: "liv" | "client"; at: string; body: string }[];
};

const testerEmail = "p.bierley@yahoo.com";

export async function listThreads(adminId: string): Promise<Thread[]> {
  const supabase = await createSupabase();
  const profileColumns = "id, email, display_name, unit, entitlements(status)";
  const { data: members, error } = await supabase
    .from("profiles")
    .select(profileColumns)
    .eq("role", "member")
    .order("display_name");
  if (error) throw error;

  const tester = await supabase
    .from("profiles")
    .select(profileColumns)
    .eq("email", testerEmail)
    .maybeSingle();
  if (tester.error) throw tester.error;

  const people = [...(members ?? [])];
  const testerProfile = tester.data;
  if (testerProfile && !people.some((person) => person.id === testerProfile.id)) {
    people.push(testerProfile);
    people.sort((a, b) => a.display_name.localeCompare(b.display_name));
  }

  const { data: notes, error: notesError } = await supabase
    .from("messages")
    .select("id, member_id, sender_id, body, created_at")
    .order("created_at");
  if (notesError) throw notesError;

  const units = new Map(
    people.map((member) => [
      member.id,
      member.unit === "kg" ? ("kg" as const) : ("lb" as const),
    ]),
  );
  const workouts = await workoutsByMember([...units.keys()], units);

  return people.map((member) => {
    const entitlement = first(member.entitlements);
    return {
      id: member.id,
      name: member.display_name,
      email: member.email,
      status: entitlement?.status === "trialing" ? "Trial" : "Member",
      workouts: workouts.get(member.id) ?? [],
      messages: (notes ?? [])
        .filter((note) => note.member_id === member.id)
        .map((note) => ({
          id: note.id,
          from: note.sender_id === adminId ? "liv" : "client",
          at: formatCalendarDate(note.created_at),
          body: note.body,
        })),
    };
  });
}

async function workoutsByMember(memberIds: string[], units: Map<string, "lb" | "kg">) {
  const grouped = new Map<string, ClientWorkout[]>();
  if (!memberIds.length) return grouped;
  let admin;
  try {
    admin = createServiceClient();
  } catch (error) {
    if (error instanceof ConfigError) return grouped;
    throw error;
  }

  const columns = [
    "id, user_id, title_snapshot, completed_at, started_at, session_sets(set_index, movement_position, reps, weight_kg, duration_seconds, distance_meters, skipped, workout_exercises(position, exercises(name), circuit_movements(position, name)))",
    "id, user_id, title_snapshot, completed_at, started_at, session_sets(set_index, movement_position, reps, weight_kg, duration_seconds, skipped, workout_exercises(position, exercises(name), circuit_movements(position, name)))",
    "id, user_id, title_snapshot, completed_at, started_at, session_sets(set_index, reps, weight_kg, duration_seconds, distance_meters, skipped, workout_exercises(exercises(name)))",
    "id, user_id, title_snapshot, completed_at, started_at, session_sets(set_index, reps, weight_kg, duration_seconds, skipped, workout_exercises(exercises(name)))",
  ];
  type ClientSession = {
    id: string;
    user_id: string;
    title_snapshot: string;
    completed_at: string | null;
    started_at: string;
    session_sets?: ClientSessionSet[] | null;
  };
  let sessions: ClientSession[] | null = null;
  let lastError: { message?: string; details?: string | null } | null = null;
  for (const column of columns) {
    const result = await admin
      .from("workout_sessions")
      .select(column)
      .in("user_id", memberIds)
      .order("started_at", { ascending: false })
      .limit(500);
    if (!result.error) {
      sessions = (result.data ?? []) as unknown as ClientSession[];
      break;
    }
    lastError = result.error;
    if (
      !schemaMentions(result.error, "movement_position") &&
      !schemaMentions(result.error, "circuit_movements") &&
      !schemaMentions(result.error, "distance_meters") &&
      !schemaMentions(result.error, "position")
    ) {
      throw result.error;
    }
  }
  if (!sessions) throw lastError ?? new Error("The client workouts could not be loaded.");

  for (const session of sessions) {
    const sets = Array.isArray(session.session_sets) ? session.session_sets : [];
    const finished = Boolean(session.completed_at);
    if (!finished && sets.length === 0) continue;
    const when = session.completed_at ?? session.started_at;
    const list = grouped.get(session.user_id) ?? [];
    list.push({
      id: session.id,
      title: session.title_snapshot,
      date: formatCalendarDate(when),
      state: finished ? "finished" : "in progress",
      sets: clientSets(sets, units.get(session.user_id) ?? "lb"),
    });
    grouped.set(session.user_id, list);
  }

  for (const [memberId, list] of grouped) {
    grouped.set(memberId, list.slice(0, 40));
  }
  return grouped;
}

export async function listOwnMessages(viewer: Viewer) {
  const supabase = await createSupabase();
  const { data, error } = await supabase
    .from("messages")
    .select("id, sender_id, body, created_at")
    .eq("member_id", viewer.id)
    .order("created_at");
  if (error) throw error;
  return (data ?? []).map((note) => ({
    id: note.id,
    from: note.sender_id === viewer.id ? ("client" as const) : ("liv" as const),
    at: formatCalendarDate(note.created_at),
    body: note.body,
  }));
}

export type LivNotice = {
  id: string;
  body: string;
};

export async function latestLivMessage(viewer: Viewer): Promise<LivNotice | null> {
  const supabase = await createSupabase();
  const { data, error } = await supabase
    .from("messages")
    .select("id, sender_id, body")
    .eq("member_id", viewer.id)
    .neq("sender_id", viewer.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { id: data.id, body: data.body };
}

export type PaymentSettings = {
  username: string | null;
  qrUrl: string | null;
};

const qrPathPattern = /^[0-9a-f-]{36}\.(png|jpe?g|webp)$/;

export async function getPaymentSettings(): Promise<PaymentSettings> {
  const supabase = await createSupabase();
  const { data, error } = await supabase
    .from("payment_settings")
    .select("venmo_username, qr_path")
    .eq("id", 1)
    .maybeSingle();
  if (error) {
    if (relationMissing(error)) return { username: null, qrUrl: null };
    throw error;
  }
  const username = data?.venmo_username?.trim() || null;
  const qrPath = data?.qr_path && qrPathPattern.test(data.qr_path) ? data.qr_path : null;
  const qrUrl = qrPath
    ? supabase.storage.from("payment-qr").getPublicUrl(qrPath).data.publicUrl
    : null;
  return { username, qrUrl };
}

export type InviteRecord = {
  email: string;
  name: string;
  invitedAt: string;
  status: "invited" | "already_had_account";
  amount: number;
};

export async function listInvites(): Promise<InviteRecord[]> {
  const supabase = await createSupabase();
  const withAmount = await supabase
    .from("invites")
    .select("email, invited_at, status, amount_cents")
    .order("invited_at", { ascending: false })
    .limit(500);
  let rows: { email: string; invited_at: string; status: string; amount_cents: number | null }[] | null =
    withAmount.data;
  if (withAmount.error) {
    if (relationMissing(withAmount.error)) return [];
    if (!schemaMentions(withAmount.error, "amount_cents")) throw withAmount.error;
    const fallback = await supabase
      .from("invites")
      .select("email, invited_at, status")
      .order("invited_at", { ascending: false })
      .limit(500);
    if (fallback.error) {
      if (relationMissing(fallback.error)) return [];
      throw fallback.error;
    }
    rows = (fallback.data ?? []).map((invite) => ({
      ...invite,
      amount_cents: membership.price * 100,
    }));
  }

  const emails = (rows ?? []).map((invite) => invite.email);
  const profiles = emails.length
    ? await supabase.from("profiles").select("email, display_name").in("email", emails)
    : { data: [] };
  const names = new Map(
    (profiles.data ?? []).map((profile) => [profile.email.toLowerCase(), profile.display_name]),
  );

  return (rows ?? []).map((invite) => {
    const storedName = names.get(invite.email.toLowerCase())?.trim();
    const cents = invite.amount_cents ?? membership.price * 100;
    return {
      email: invite.email,
      name: storedName || invite.email.split("@")[0] || invite.email,
      invitedAt: formatCalendarDate(invite.invited_at),
      status: invite.status === "already_had_account" ? "already_had_account" : "invited",
      amount: cents / 100,
    };
  });
}

export type RecurringExpense = {
  id: string;
  name: string;
  amount: number;
  dayOfMonth: number;
  startsOn: string;
};

export type ExpenseCharge = {
  id: string;
  name: string;
  amount: number;
  spentOn: string;
  spentOnLabel: string;
  recurring: boolean;
};

export type ExpenseBook = {
  recurring: RecurringExpense[];
  charges: ExpenseCharge[];
};

export const expenseStoreObject = "finances/00000000-0000-4000-8000-000000000002";

const supabaseExpense = {
  id: "supabase",
  name: "Supabase",
  amount_cents: 2665,
  day_of_month: 26,
  starts_on: "2026-12-26",
};

type ExpenseRuleRow = {
  id: string;
  name: string;
  amount_cents: number;
  day_of_month: number;
  starts_on: string;
  active?: boolean;
};

type ExpenseRow = {
  id: string;
  name: string;
  amount_cents: number;
  spent_on: string;
};

type ExpenseStore = {
  recurring: ExpenseRuleRow[];
  expenses: ExpenseRow[];
};

export async function listExpenseBook(): Promise<ExpenseBook> {
  const today = calendarToday();
  const table = await readExpenseTables();
  if (table) return expenseBook(table, today);
  const stored = await readExpenseStore();
  return expenseBook(stored, today);
}

async function readExpenseTables(): Promise<ExpenseStore | null> {
  const supabase = await createSupabase();
  const rules = await supabase
    .from("expense_rules")
    .select("id, name, amount_cents, day_of_month, starts_on, active")
    .order("name");
  if (rules.error) {
    if (relationMissing(rules.error)) return null;
    throw rules.error;
  }
  const expenses = await supabase
    .from("expenses")
    .select("id, name, amount_cents, spent_on")
    .order("spent_on", { ascending: false });
  if (expenses.error) {
    if (relationMissing(expenses.error)) return null;
    throw expenses.error;
  }
  const recurring = (rules.data ?? []) as ExpenseRuleRow[];
  if (!recurring.some((rule) => rule.id === supabaseExpense.id)) {
    const inserted = await supabase.from("expense_rules").insert(supabaseExpense).select("id");
    if (!inserted.error) recurring.push({ ...supabaseExpense, active: true });
  }
  return {
    recurring: recurring.filter((rule) => rule.active !== false),
    expenses: (expenses.data ?? []) as ExpenseRow[],
  };
}

export async function readExpenseStore(): Promise<ExpenseStore> {
  try {
    const supabase = createServiceClient();
    const { data, error } = await supabase.storage.from("exercise-videos").download(expenseStoreObject);
    if (error || !data) return seedExpenseStore();
    const parsed = JSON.parse(await data.text()) as ExpenseStore;
    const store = {
      recurring: Array.isArray(parsed.recurring) ? parsed.recurring : [],
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
    };
    if (!store.recurring.some((rule) => rule.id === supabaseExpense.id)) {
      store.recurring.push(supabaseExpense);
      await writeExpenseStore(store);
    }
    return store;
  } catch {
    return seedExpenseStore();
  }
}

export async function writeExpenseStore(store: ExpenseStore) {
  const supabase = createServiceClient();
  const { error } = await supabase.storage.from("exercise-videos").upload(
    expenseStoreObject,
    new Blob([JSON.stringify(store)], { type: "video/mp4" }),
    { upsert: true, contentType: "video/mp4" },
  );
  return error ? "The expense could not be saved." : null;
}

function seedExpenseStore(): ExpenseStore {
  return { recurring: [supabaseExpense], expenses: [] };
}

function expenseBook(store: ExpenseStore, today: string): ExpenseBook {
  const recurring = store.recurring.map((rule) => ({
    id: rule.id,
    name: rule.name,
    amount: rule.amount_cents / 100,
    dayOfMonth: rule.day_of_month,
    startsOn: rule.starts_on,
  }));
  const charges = [
    ...store.expenses.map((expense) => ({
      id: expense.id,
      name: expense.name,
      amount: expense.amount_cents / 100,
      spentOn: expense.spent_on,
      spentOnLabel: formatCalendarDate(expense.spent_on),
      recurring: false,
    })),
    ...recurring.flatMap((rule) => recurringCharges(rule, today)),
  ].sort((a, b) => b.spentOn.localeCompare(a.spentOn) || a.name.localeCompare(b.name));
  return { recurring, charges };
}

function recurringCharges(rule: RecurringExpense, today: string): ExpenseCharge[] {
  const charges: ExpenseCharge[] = [];
  let year = Number(rule.startsOn.slice(0, 4));
  let month = Number(rule.startsOn.slice(5, 7));
  let spentOn = isoDate(year, month, rule.dayOfMonth);
  if (spentOn < rule.startsOn) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    spentOn = isoDate(year, month, rule.dayOfMonth);
  }
  while (spentOn <= today) {
    charges.push({
      id: `${rule.id}:${spentOn}`,
      name: rule.name,
      amount: rule.amount,
      spentOn,
      spentOnLabel: formatCalendarDate(spentOn),
      recurring: true,
    });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    spentOn = isoDate(year, month, rule.dayOfMonth);
  }
  return charges;
}

function calendarToday() {
  const now = new Date();
  return isoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

function isoDate(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export async function openWorkoutId(viewer: Viewer) {
  const supabase = await createSupabase();
  const { data } = await supabase
    .from("workout_sessions")
    .select("workout_id")
    .eq("user_id", viewer.id)
    .is("completed_at", null)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.workout_id ?? null;
}

export { ConfigError };

const circuitSelectBase =
  "circuit_movements(position, name, tracking_type, target_reps, target_reps_label, target_duration_seconds)";

const workoutExerciseColumnsBase =
  "id, position, cue, tracking_type, sets, target_reps, target_reps_label, target_duration_seconds, rest_seconds, exercises(id, name, coaching, video_path, published)";

function workoutColumns(phases: boolean, circuits: boolean, warmup: boolean, distance: boolean) {
  const circuitSelect = distance
    ? circuitSelectBase.replace(
        "target_duration_seconds)",
        "target_duration_seconds, target_distance_meters)",
      )
    : circuitSelectBase;
  const exerciseColumns = distance
    ? workoutExerciseColumnsBase.replace(
        "target_duration_seconds, rest_seconds",
        "target_duration_seconds, target_distance_meters, rest_seconds",
      )
    : workoutExerciseColumnsBase;
  const exercises = `workout_exercises(${exerciseColumns}${circuits ? `, ${circuitSelect}` : ""})`;
  const phaseColumns = phases
    ? ", phase_id, phases(id, title, position, starts_week, ends_week)"
    : "";
  const warmupColumn = warmup ? ", warmup" : "";
  return `id, program_id, title, summary${warmupColumn}, published, position${phaseColumns}, ${exercises}`;
}

async function selectWorkouts(
  supabase: Awaited<ReturnType<typeof createSupabase>>,
  filter: { programId?: string; workoutId?: string },
) {
  let phases = true;
  let circuits = true;
  let warmup = true;
  let distance = true;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    let query = supabase.from("workouts").select(workoutColumns(phases, circuits, warmup, distance));
    if (filter.programId) query = query.eq("program_id", filter.programId);
    if (filter.workoutId) query = query.eq("id", filter.workoutId);
    const result = filter.workoutId
      ? await query.maybeSingle()
      : await query.order("position");
    if (!result.error) return result;
    const missingDistance = schemaMentions(result.error, "target_distance_meters");
    const missingWarmup = schemaMentions(result.error, "warmup");
    const missingCircuit = schemaMentions(result.error, "circuit_movements");
    const missingPhase =
      schemaMentions(result.error, "phase") ||
      (phaseSchemaMissing(result.error) && !missingWarmup && !missingCircuit && !missingDistance);
    if (distance && missingDistance) {
      distance = false;
      continue;
    }
    if (warmup && missingWarmup) {
      warmup = false;
      continue;
    }
    if (circuits && missingCircuit) {
      circuits = false;
      continue;
    }
    if (phases && missingPhase) {
      phases = false;
      continue;
    }
    return result;
  }
  return { data: null, error: { message: "The workouts could not be loaded." } };
}

async function loadOpenSession(
  supabase: Awaited<ReturnType<typeof createSupabase>>,
  userId: string,
  workoutId: string,
) {
  const columns = [
    "id, session_sets(workout_exercise_id, set_index, movement_position, reps, weight_kg, duration_seconds, distance_meters, skipped)",
    "id, session_sets(workout_exercise_id, set_index, movement_position, reps, weight_kg, duration_seconds, skipped)",
    "id, session_sets(workout_exercise_id, set_index, reps, weight_kg, duration_seconds, skipped)",
  ];
  for (const column of columns) {
    const result = await supabase
      .from("workout_sessions")
      .select(column)
      .eq("user_id", userId)
      .eq("workout_id", workoutId)
      .is("completed_at", null)
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!result.error) return result.data;
    if (
      !schemaMentions(result.error, "movement_position") &&
      !schemaMentions(result.error, "distance_meters")
    ) {
      throw result.error;
    }
  }
  return null;
}

async function loadPreviousSession(
  supabase: Awaited<ReturnType<typeof createSupabase>>,
  userId: string,
  workoutId: string,
) {
  const columns = [
    "id, session_sets(workout_exercise_id, set_index, movement_position, reps, weight_kg, duration_seconds, distance_meters, skipped)",
    "id, session_sets(workout_exercise_id, set_index, movement_position, reps, weight_kg, duration_seconds, skipped)",
    "id, session_sets(workout_exercise_id, set_index, reps, weight_kg, duration_seconds, skipped)",
  ];
  for (const column of columns) {
    const result = await supabase
      .from("workout_sessions")
      .select(column)
      .eq("user_id", userId)
      .eq("workout_id", workoutId)
      .not("completed_at", "is", null)
      .order("completed_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!result.error) return result.data;
    if (
      !schemaMentions(result.error, "movement_position") &&
      !schemaMentions(result.error, "distance_meters")
    ) {
      throw result.error;
    }
  }
  return null;
}

type SessionSetRow = {
  workout_exercise_id: string;
  set_index: number;
  movement_position?: number | null;
  reps: number | null;
  weight_kg: number | null;
  duration_seconds: number | null;
  distance_meters?: number | null;
  skipped: boolean;
};

function setsByExercise(sets: SessionSetRow[] | undefined, unit: "lb" | "kg") {
  const logged = new Map<string, LoggedSet[]>();
  for (const set of sets ?? []) {
    const rows = logged.get(set.workout_exercise_id) ?? [];
    rows.push({
      setIndex: set.set_index,
      movement: set.movement_position ?? 1,
      reps: set.reps ?? undefined,
      weight: set.weight_kg == null ? undefined : fromKilograms(Number(set.weight_kg), unit),
      durationSeconds: set.duration_seconds ?? undefined,
      distanceMeters: set.distance_meters == null ? undefined : Number(set.distance_meters),
      skipped: set.skipped || undefined,
    });
    logged.set(set.workout_exercise_id, rows);
  }
  return logged;
}

export async function listPhases(programId?: string): Promise<Phase[]> {
  const supabase = await createSupabase();
  let query = supabase
    .from("phases")
    .select("id, program_id, title, summary, position, starts_week, ends_week")
    .order("position");
  if (programId) query = query.eq("program_id", programId);
  const { data, error } = await query;
  if (error) {
    if (relationMissing(error)) return [];
    throw error;
  }
  return (data ?? []).map((phase) => ({
    id: phase.id,
    programId: phase.program_id,
    title: phase.title,
    summary: phase.summary,
    position: phase.position,
    startsWeek: phase.starts_week,
    endsWeek: phase.ends_week,
  }));
}

function toWorkout(
  row: WorkoutRow,
  logged: [string, LoggedSet[]][],
  previous: [string, LoggedSet[]][] = [],
): Workout {
  const byExercise = new Map(logged);
  const previousByExercise = new Map(previous);
  const links = [...(row.workout_exercises ?? [])].sort((a, b) => a.position - b.position);
  const phase = first(row.phases);
  return {
    id: row.id,
    programId: row.program_id,
    title: row.title,
    summary: row.summary,
    warmup: row.warmup?.trim() || undefined,
    phaseId: row.phase_id,
    phaseTitle: phase?.title ?? null,
    phasePosition: phase?.position ?? null,
    phaseStartsWeek: phase?.starts_week ?? null,
    exercises: links.map((link) => {
      const exercise = first(link.exercises);
      const sets = (byExercise.get(link.id) ?? []).filter((set) => set);
      const logged: LoggedSet[] = [];
      for (const set of sets) {
        if ((set.movement ?? 1) !== 1) continue;
        logged[set.setIndex ?? logged.length] = set;
      }
      const movements = circuitMovements(link.circuit_movements);
      return {
        id: link.id,
        name: exercise?.name ?? "Exercise",
        coaching: exercise?.coaching ?? "",
        cue: link.cue ?? undefined,
        trackingType: link.tracking_type,
        sets: link.sets,
        targetReps: link.target_reps ?? undefined,
        targetRepsLabel: link.target_reps_label?.trim() || undefined,
        targetDurationSeconds: link.target_duration_seconds ?? undefined,
        targetDistanceMeters:
          link.target_distance_meters == null ? undefined : Number(link.target_distance_meters),
        restSeconds: link.rest_seconds,
        logged: logged.filter((set) => set),
        allLogs: sets,
        previous: (previousByExercise.get(link.id) ?? []).filter((set) => set),
        movements: movements.length >= 2 ? movements : undefined,
        hasVideo: Boolean(exercise?.video_path),
        published: exercise?.published ?? true,
      } satisfies Exercise;
    }),
  };
}

function circuitMovementName(
  rows: { position: number; name: string }[] | null | undefined,
  position: number | null | undefined,
) {
  const match = (rows ?? []).find((row) => row.position === (position ?? 1));
  return match?.name?.trim() || "";
}

async function loadProgressRows(
  supabase: Awaited<ReturnType<typeof createSupabase>>,
  userId: string,
  columns: string,
) {
  const { data, error } = await supabase
    .from("workout_sessions")
    .select(columns)
    .eq("user_id", userId)
    .order("started_at", { ascending: true });
  if (error) throw error;
  return data;
}

function circuitMovements(rows: CircuitRow[] | null | undefined): CircuitMovement[] {
  return [...(rows ?? [])]
    .sort((a, b) => a.position - b.position)
    .slice(0, 3)
    .map((movement) => ({
      position: movement.position,
      name: movement.name,
      trackingType: movement.tracking_type,
      targetReps: movement.target_reps ?? undefined,
      targetRepsLabel: movement.target_reps_label?.trim() || undefined,
      targetDurationSeconds: movement.target_duration_seconds ?? undefined,
      targetDistanceMeters:
        movement.target_distance_meters == null ? undefined : Number(movement.target_distance_meters),
    }));
}

function readSex(value: unknown): "female" | "male" | null {
  return value === "female" || value === "male" ? value : null;
}

function schemaMentions(error: { message?: string; details?: string | null }, name: string) {
  return `${error.message ?? ""} ${error.details ?? ""}`.includes(name);
}

function relationMissing(error: { code?: string }) {
  return error.code === "42P01" || error.code === "PGRST205";
}

function phaseSchemaMissing(error: { code?: string }) {
  return relationMissing(error) || error.code === "42703" || error.code === "PGRST200";
}

function first<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function membershipOpen(
  role: "member" | "admin",
  status: string,
  endsAt: string | null,
) {
  if (role === "admin") return true;
  if (status !== "trialing" && status !== "active" && status !== "grace") return false;
  if (!endsAt) return status !== "trialing";
  const end = Date.parse(endsAt);
  return !Number.isNaN(end) && end > Date.now();
}

export type PublicExercise = {
  name: string;
  prescription: string;
  rest: string;
  cue: string;
  coaching: string;
};

export type LandingSample = {
  weight: string;
  reps: string;
  seconds: string;
  meters: string;
};

export type LandingFeature = {
  id: string;
  name: string;
  prescription: string;
  rest: string;
  cue: string;
  coaching: string;
  hasVideo: boolean;
  trackingType: TrackingType;
  samples: LandingSample[];
};

export type PublicDay = {
  title: string;
  summary: string;
  featured: LandingFeature;
  exercises: PublicExercise[];
};

const fallbackPinId = "goblet-squat-a8eae0a55b56";
const landingPinObject = "landing-pin/00000000-0000-4000-8000-000000000001";
const exerciseIdPattern = /^[a-z0-9-]{1,80}$/;

const emptySample: LandingSample = { weight: "", reps: "", seconds: "", meters: "" };

export const gobletDay: PublicDay = {
  title: "Lower Body + Core",
  summary:
    "Primarily for lower body strength. Introducing movements that we will build on as a foundation to Phase 2-4.",
  featured: {
    id: fallbackPinId,
    name: "Goblet Squat",
    prescription: "3 × 8-12",
    rest: "1 min rest",
    cue: "Purpose: Squat Foundation",
    coaching: "Regression - Box squat if concerned about balance.",
    hasVideo: true,
    trackingType: "weight_reps",
    samples: [
      { weight: "15", reps: "8", seconds: "", meters: "" },
      { weight: "20", reps: "10", seconds: "", meters: "" },
      emptySample,
    ],
  },
  exercises: [
    { name: "Box Jump", prescription: "3 × 5", rest: "1 min rest", cue: "Purpose: Power", coaching: "" },
    {
      name: "Goblet Squat",
      prescription: "3 × 8-12",
      rest: "1 min rest",
      cue: "Purpose: Squat Foundation",
      coaching: "Regression - Box squat if concerned about balance.",
    },
    {
      name: "Dumbbell RDL",
      prescription: "3 × 8-10",
      rest: "1:30 rest",
      cue: "purpose: hinge pattern, glute and hamstring development",
      coaching: "",
    },
    {
      name: "Lunges",
      prescription: "3 × 8",
      rest: "1:30 rest",
      cue: "Purpose: Balance, uni-lateral exercise, targets quads and builds into the \"running pattern\"",
      coaching: "",
    },
    {
      name: "Banded Glute Bridge",
      prescription: "2 × 8-12",
      rest: "1 min rest",
      cue: "Purpose- Glutes / Abduction / Posterior Chain",
      coaching: "",
    },
    {
      name: "Kettlebell Farmers Hold Calf Raise",
      prescription: "2 × 15",
      rest: "0:45 rest",
      cue: "Purpose- Calves, grip, stability",
      coaching: "",
    },
    {
      name: "Pilates Ball Dead Bug",
      prescription: "3 × 8",
      rest: "1 min rest",
      cue: "Purpose: core, bracing, unilateral and transverse motor skills,",
      coaching: "",
    },
    {
      name: "Cardio- Jump Rope",
      prescription: "3 × 2:00",
      rest: "1 min rest",
      cue: "HIIT / athletic coordination",
      coaching: "",
    },
  ],
};

export async function landingPinId() {
  try {
    return await readPinnedLinkId(createServiceClient());
  } catch {
    return fallbackPinId;
  }
}

export async function landingDay(): Promise<PublicDay> {
  try {
    const supabase = createServiceClient();
    const pinnedId = await readPinnedLinkId(supabase);
    const { data: link } = await supabase
      .from("workout_exercises")
      .select("workout_id")
      .eq("id", pinnedId)
      .maybeSingle();
    const workoutId = link?.workout_id ?? "lower-body-core-ad70ad45ddd1";
    return (await loadLandingDay(supabase, workoutId, pinnedId)) ?? gobletDay;
  } catch {
    return gobletDay;
  }
}

async function readPinnedLinkId(supabase: ReturnType<typeof createServiceClient>) {
  const { data, error } = await supabase
    .from("payment_settings")
    .select("pinned_link_id")
    .eq("id", 1)
    .maybeSingle();
  const pinned = data?.pinned_link_id;
  if (!error && typeof pinned === "string" && exerciseIdPattern.test(pinned)) return pinned;
  const stored = await readStoredPin(supabase);
  return stored ?? fallbackPinId;
}

async function readStoredPin(supabase: ReturnType<typeof createServiceClient>) {
  const { data, error } = await supabase.storage.from("exercise-videos").download(landingPinObject);
  if (error || !data) return null;
  const text = (await data.text()).trim();
  return exerciseIdPattern.test(text) ? text : null;
}

export async function storeLandingPin(
  supabase: ReturnType<typeof createServiceClient>,
  exerciseId: string,
) {
  const { error } = await supabase
    .from("payment_settings")
    .update({ pinned_link_id: exerciseId, updated_at: new Date().toISOString() })
    .eq("id", 1);
  if (!error) return null;
  const missing =
    error.code === "42703" ||
    error.code === "PGRST204" ||
    `${error.message ?? ""}`.includes("pinned_link_id");
  if (!missing) return "The landing page could not be updated.";
  const { error: uploadError } = await supabase.storage.from("exercise-videos").upload(
    landingPinObject,
    new Blob([exerciseId], { type: "video/mp4" }),
    { upsert: true, contentType: "video/mp4" },
  );
  return uploadError ? "The landing page could not be updated." : null;
}

async function loadLandingDay(
  supabase: ReturnType<typeof createServiceClient>,
  workoutId: string,
  pinnedId: string,
) {
  const selectWithDistance =
    "title, summary, workout_exercises(id, position, cue, tracking_type, sets, target_reps, target_reps_label, target_duration_seconds, target_distance_meters, rest_seconds, exercises(name, coaching, video_path, published))";
  const selectPlain = selectWithDistance.replace(", target_distance_meters", "");
  let result = await supabase
    .from("workouts")
    .select(selectWithDistance)
    .eq("id", workoutId)
    .eq("published", true)
    .maybeSingle();
  if (result.error && schemaMentions(result.error, "target_distance_meters")) {
    result = await supabase
      .from("workouts")
      .select(selectPlain)
      .eq("id", workoutId)
      .eq("published", true)
      .maybeSingle();
  }
  if (result.error || !result.data) return null;
  const links = [...(result.data.workout_exercises ?? [])].sort(
    (a, b) => (a.position ?? 0) - (b.position ?? 0),
  );
  const mapped = links.flatMap((link) => {
    const exercise = Array.isArray(link.exercises) ? link.exercises[0] : link.exercises;
    if (!exercise?.name || exercise.published === false) return [];
    const trackingType = landingTracking(link.tracking_type);
    const reps = link.target_reps_label?.trim() || link.target_reps;
    const prescription =
      trackingType === "duration"
        ? `${link.sets} × ${formatDuration(link.target_duration_seconds ?? 0)}`
        : trackingType === "distance"
          ? `${link.sets} × ${formatMeters(Number(link.target_distance_meters ?? 0))}`
          : `${link.sets} × ${reps ?? ""}`;
    return [
      {
        id: link.id as string,
        name: exercise.name as string,
        prescription,
        rest: restLabel(link.rest_seconds ?? 0),
        cue: (link.cue?.trim() ?? "") as string,
        coaching: (exercise.coaching?.trim() ?? "") as string,
        hasVideo: Boolean(exercise.video_path),
        trackingType,
        samples: sampleSets(link, trackingType),
      },
    ];
  });
  const featured =
    mapped.find((exercise) => exercise.id === pinnedId) ??
    mapped.find((exercise) => exercise.id === fallbackPinId) ??
    mapped[0];
  if (!featured) return null;
  return {
    title: result.data.title as string,
    summary: (result.data.summary ?? "") as string,
    featured,
    exercises: mapped.map(({ name, prescription, rest, cue, coaching }) => ({
      name,
      prescription,
      rest,
      cue,
      coaching,
    })),
  };
}

function landingTracking(value: string): TrackingType {
  if (value === "reps" || value === "duration" || value === "distance") return value;
  return "weight_reps";
}

function sampleSets(
  link: {
    sets?: number | null;
    target_reps?: number | null;
    target_reps_label?: string | null;
    target_duration_seconds?: number | null;
    target_distance_meters?: number | string | null;
  },
  trackingType: TrackingType,
): LandingSample[] {
  const count = Math.min(Math.max(link.sets ?? 1, 1), 12);
  const [low, high] = repEnds(link.target_reps_label, link.target_reps);
  const mid = Math.round((low + high) / 2);
  return Array.from({ length: count }, (_, index) => {
    if (index === count - 1) return emptySample;
    if (trackingType === "duration") {
      return { ...emptySample, seconds: String(link.target_duration_seconds ?? 0) };
    }
    if (trackingType === "distance") {
      return { ...emptySample, meters: String(Number(link.target_distance_meters ?? 0)) };
    }
    if (trackingType === "reps") return { ...emptySample, reps: String(low) };
    return {
      ...emptySample,
      weight: String(15 + index * 5),
      reps: String(index === 0 ? low : mid),
    };
  });
}

function repEnds(label: string | null | undefined, target: number | null | undefined) {
  const nums = (label ?? "")
    .match(/\d+/g)
    ?.map(Number)
    .filter((value) => value >= 1 && value <= 500) ?? [];
  const low = nums[0] ?? (target && target > 0 ? target : 8);
  const high = nums[1] ?? low;
  return [low, high] as const;
}

function daysUntil(iso: string | null) {
  if (!iso) return 0;
  const end = Date.parse(iso);
  if (Number.isNaN(end)) return 0;
  return Math.max(0, Math.ceil((end - Date.now()) / 86_400_000));
}

type ClientSessionSet = {
  set_index: number;
  movement_position?: number | null;
  reps: number | null;
  weight_kg: number | null;
  duration_seconds: number | null;
  distance_meters?: number | string | null;
  skipped: boolean;
  workout_exercises:
    | {
        position?: number | null;
        exercises: { name: string } | { name: string }[] | null;
        circuit_movements?: { position: number; name: string }[] | null;
      }
    | {
        position?: number | null;
        exercises: { name: string } | { name: string }[] | null;
        circuit_movements?: { position: number; name: string }[] | null;
      }[]
    | null;
};

function clientSets(sets: ClientSessionSet[], unit: "lb" | "kg"): ClientSet[] {
  return [...sets]
    .sort((a, b) => {
      const linkA = first(a.workout_exercises);
      const linkB = first(b.workout_exercises);
      const positionA = linkA?.position ?? 0;
      const positionB = linkB?.position ?? 0;
      if (positionA !== positionB) return positionA - positionB;
      const movementA = a.movement_position ?? 1;
      const movementB = b.movement_position ?? 1;
      if (movementA !== movementB) return movementA - movementB;
      return a.set_index - b.set_index;
    })
    .map((set) => {
      const link = first(set.workout_exercises);
      const exercise = first(link?.exercises ?? null);
      const movementName = circuitMovementName(link?.circuit_movements, set.movement_position);
      const name = movementName || exercise?.name?.trim() || "Exercise";
      if (set.skipped) {
        return {
          exercise: name,
          set: set.set_index + 1,
          weight: "—",
          reps: "Skipped",
          time: "—",
          distance: "—",
          skipped: true,
        };
      }
      return {
        exercise: name,
        set: set.set_index + 1,
        weight:
          set.weight_kg != null ? `${fromKilograms(Number(set.weight_kg), unit)} ${unit}` : "—",
        reps: set.reps != null ? String(set.reps) : "—",
        time: set.duration_seconds != null ? formatDuration(set.duration_seconds) : "—",
        distance:
          set.distance_meters != null ? formatMeters(Number(set.distance_meters)) : "—",
        skipped: false,
      };
    });
}

function describeSets(
  sets: {
    set_index: number;
    reps: number | null;
    weight_kg: number | null;
    duration_seconds: number | null;
    distance_meters?: number | string | null;
    skipped: boolean;
    workout_exercises: { exercises: { name: string } | { name: string }[] } | { exercises: { name: string } | { name: string }[] }[] | null;
  }[],
  unit: "lb" | "kg",
) {
  const groups = new Map<string, string[]>();
  for (const set of [...sets].sort((a, b) => a.set_index - b.set_index)) {
    const link = first(set.workout_exercises);
    const exercise = first(link?.exercises ?? null);
    const name = exercise?.name ?? "Exercise";
    const detail = set.skipped
      ? "skipped"
      : set.distance_meters != null
        ? formatMeters(Number(set.distance_meters))
        : set.duration_seconds != null
          ? `${set.duration_seconds}s`
        : set.weight_kg != null
          ? `${fromKilograms(Number(set.weight_kg), unit)} ${unit} × ${set.reps ?? 0}`
          : `${set.reps ?? 0}`;
    groups.set(name, [...(groups.get(name) ?? []), detail]);
  }
  const text = [...groups.entries()].map(([name, values]) => `${name} ${values.join(", ")}`).join(" · ");
  return text || "Completed";
}
