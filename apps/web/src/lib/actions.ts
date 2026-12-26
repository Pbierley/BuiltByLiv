"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { toKilograms } from "@/lib/units";
import {
  exerciseCreateSchema,
  exerciseUpdateSchema,
  phaseAssignSchema,
  messageSchema,
  passwordError,
  profileSchema,
  sessionSaveSchema,
  signInSchema,
  signUpSchema,
  videoIdSchema,
  MAX_QR_BYTES,
  inviteEmailSchema,
  saleAmountSchema,
  expenseSchema,
  recurringExpenseSchema,
  workoutOrderSchema,
  parseVenmoUsername,
  weighInSchema,
  workoutDraftSchema,
  workoutRenameSchema,
  workoutWarmupSchema,
} from "@/lib/validation";
import {
  createServiceClient,
  createSupabase,
  siteOrigin,
  ConfigError,
} from "@/lib/supabase/server";
import { accessEndsAt, membership, normalizeRepTarget } from "@/lib/content";
import {
  getViewer,
  readExpenseStore,
  storeLandingPin,
  writeExpenseStore,
} from "@/lib/queries";

export type ActionResult = { error?: string; ok?: boolean; message?: string };

function safeNext(value: FormDataEntryValue | null, fallback: string) {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return fallback;
  }
  return value;
}

export async function signUp(formData: FormData): Promise<ActionResult> {
  const parsed = signUpSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    unit: formData.get("unit"),
    sex: formData.get("sex"),
    coachingAck: formData.get("coaching") === "on" ? "yes" : "",
  });
  if (!parsed.success) return { error: "Choose female or male, then check your name, email, and password." };

  const passwordProblem = passwordError(parsed.data.password, parsed.data.email);
  if (passwordProblem) return { error: passwordProblem };

  try {
    const supabase = await createSupabase();
    const origin = siteOrigin((await headers()).get("origin"));
    const { data, error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        emailRedirectTo: `${origin}/auth/callback?next=/app`,
        data: {
          display_name: parsed.data.name,
          unit: parsed.data.unit,
          sex: parsed.data.sex,
          coaching_ack: "yes",
        },
      },
    });
    if (error) {
      if (/already registered/i.test(error.message)) {
        return { error: "That email already has an account. Log in instead." };
      }
      return { error: "The account could not be created. Try again in a minute." };
    }
    if (data.session) redirect("/app");
    redirect("/verify");
  } catch (error) {
    if (error instanceof ConfigError) return { error: "Accounts are not configured yet." };
    throw error;
  }
}

export async function signIn(formData: FormData): Promise<ActionResult> {
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: "Enter the email and password for your account." };

  try {
    const supabase = await createSupabase();
    const { error } = await supabase.auth.signInWithPassword(parsed.data);
    if (error) {
      if (/confirm/i.test(error.message)) {
        return { error: "Confirm your email, then log in." };
      }
      return { error: "Email or password is incorrect." };
    }
  } catch (error) {
    if (error instanceof ConfigError) return { error: "Accounts are not configured yet." };
    throw error;
  }

  redirect(safeNext(formData.get("next"), "/app"));
}

export async function requestPasswordReset(formData: FormData): Promise<ActionResult> {
  const email = String(formData.get("email") ?? "").trim();
  if (!email.includes("@") || email.length > 320) return { error: "Enter a valid email." };

  try {
    const supabase = await createSupabase();
    const origin = siteOrigin((await headers()).get("origin"));
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${origin}/auth/callback?next=/reset`,
    });
    if (error) return { error: "The reset email could not be sent. Wait a moment and try again." };
  } catch (error) {
    if (error instanceof ConfigError) return { error: "Accounts are not configured yet." };
    throw error;
  }

  redirect("/forgot/sent");
}

export async function updatePassword(formData: FormData): Promise<ActionResult> {
  const password = String(formData.get("password") ?? "");
  const problem = passwordError(password, "");
  if (problem) return { error: problem };

  try {
    const supabase = await createSupabase();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) return { error: "The password could not be changed. Open the reset link again." };
  } catch (error) {
    if (error instanceof ConfigError) return { error: "Accounts are not configured yet." };
    throw error;
  }

  redirect("/app");
}

export async function signOut() {
  const supabase = await createSupabase();
  await supabase.auth.signOut();
  redirect("/");
}

export async function signInWithGoogle() {
  const supabase = await createSupabase();
  const origin = siteOrigin((await headers()).get("origin"));
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${origin}/auth/callback?next=/app` },
  });
  if (error || !data.url) redirect("/login?error=provider");
  redirect(data.url);
}

export async function acknowledgeCoaching() {
  const supabase = await createSupabase();
  const { error } = await supabase.rpc("acknowledge_coaching");
  if (error) redirect("/acknowledge?error=1");
  redirect("/app");
}

export async function saveProfile(formData: FormData): Promise<ActionResult> {
  const rawSex = formData.get("sex");
  const parsed = profileSchema.safeParse({
    name: formData.get("name"),
    unit: formData.get("unit"),
    sex: rawSex === "female" || rawSex === "male" ? rawSex : undefined,
  });
  if (!parsed.success) return { error: "Check the name and units." };
  const viewer = await getViewer();
  if (!viewer) return { error: "Log in again." };

  const supabase = await createSupabase();
  if (parsed.data.sex) {
    await supabase.auth.updateUser({ data: { sex: parsed.data.sex } });
  }
  const profile = {
    display_name: parsed.data.name,
    unit: parsed.data.unit,
    ...(parsed.data.sex ? { sex: parsed.data.sex } : {}),
  };
  const { error } = await supabase.from("profiles").update(profile).eq("id", viewer.id);
  if (error && parsed.data.sex && columnMissing(error, "sex")) {
    const retry = await supabase
      .from("profiles")
      .update({ display_name: parsed.data.name, unit: parsed.data.unit })
      .eq("id", viewer.id);
    if (retry.error) return { error: "The profile could not be saved." };
    revalidatePath("/app", "layout");
    return { ok: true };
  }
  if (error) return { error: "The profile could not be saved." };
  revalidatePath("/app", "layout");
  return { ok: true };
}

export async function saveWeighIn(formData: FormData): Promise<ActionResult> {
  const parsed = weighInSchema.safeParse({
    weighedOn: formData.get("date"),
    weight: Number(formData.get("weight")),
  });
  if (!parsed.success) return { error: "Enter a date and a weight." };
  const viewer = await getViewer();
  if (!viewer) return { error: "Log in again." };
  if (viewer.status === "expired") {
    return { error: "Renew the membership to add a weigh-in. Past entries stay visible." };
  }

  const supabase = await dataClient(viewer.role);
  const { error } = await supabase.from("body_weight_entries").insert({
    user_id: viewer.id,
    weighed_on: parsed.data.weighedOn,
    weight_kg: toKilograms(parsed.data.weight, viewer.unit),
  });
  if (error) return { error: "The weigh-in could not be saved." };
  revalidatePath("/app/weight");
  revalidatePath("/app");
  return { ok: true };
}

export async function deleteWeighIn(id: string): Promise<ActionResult> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "That entry was not found." };
  const viewer = await getViewer();
  if (!viewer) return { error: "Log in again." };
  const supabase = await dataClient(viewer.role);
  const { error } = await supabase.from("body_weight_entries").delete().eq("id", id).eq("user_id", viewer.id);
  if (error) return { error: "The weigh-in could not be removed." };
  revalidatePath("/app/weight");
  revalidatePath("/app");
  return { ok: true };
}

export async function saveSession(input: unknown): Promise<ActionResult> {
  const parsed = sessionSaveSchema.safeParse(input);
  if (!parsed.success) return { error: sessionInputError(parsed.error.issues) };
  const viewer = await getViewer();
  if (!viewer) return { error: "Log in again." };
  if (viewer.status === "expired") {
    return { error: "Renew the membership to log a workout. History stays visible." };
  }

  const supabase = await dataClient(viewer.role);
  const { data: workout } = await supabase
    .from("workouts")
    .select("id, title")
    .eq("id", parsed.data.workoutId)
    .maybeSingle();
  if (!workout) return { error: "That workout is not available." };

  const { data: existing } = await supabase
    .from("workout_sessions")
    .select("id")
    .eq("user_id", viewer.id)
    .eq("workout_id", workout.id)
    .is("completed_at", null)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  let sessionId = existing?.id as string | undefined;
  if (!sessionId) {
    const { data: created, error } = await supabase
      .from("workout_sessions")
      .insert({
        user_id: viewer.id,
        workout_id: workout.id,
        title_snapshot: workout.title,
      })
      .select("id")
      .single();
    if (error || !created) return { error: "The workout could not be saved." };
    sessionId = created.id;
  }
  if (!sessionId) return { error: "The workout could not be saved." };

  const rows = parsed.data.sets
    .filter(
      (set) =>
        set.skipped ||
        set.reps != null ||
        set.weight != null ||
        set.durationSeconds != null ||
        set.distanceMeters != null,
    )
    .map((set) => ({
      session_id: sessionId,
      workout_exercise_id: set.exerciseId,
      set_index: set.index,
      tracking_type:
        set.distanceMeters != null
          ? "distance"
          : set.durationSeconds != null
            ? "duration"
            : set.weight != null
              ? "weight_reps"
              : "reps",
      movement_position: set.movement ?? 1,
      reps: set.reps ?? null,
      weight_kg: set.weight == null ? null : toKilograms(set.weight, viewer.unit),
      duration_seconds: set.durationSeconds ?? null,
      distance_meters: set.distanceMeters ?? null,
      skipped: Boolean(set.skipped),
    }));

  const previous = await readSessionSets(supabase, sessionId);
  if (previous.error) return { error: "The set log could not be saved." };
  const { error: deleteError } = await supabase
    .from("session_sets")
    .delete()
    .eq("session_id", sessionId);
  if (deleteError) return { error: "The set log could not be saved." };
  if (rows.length) {
    const message = await insertSessionSets(supabase, rows);
    if (message) {
      if (previous.rows.length) await insertSessionSets(supabase, previous.rows);
      return { error: message };
    }
  }

  if (parsed.data.complete) {
    const { error } = await supabase
      .from("workout_sessions")
      .update({ completed_at: new Date().toISOString() })
      .eq("id", sessionId);
    if (error) return { error: "The workout could not be completed." };
  }

  revalidatePath("/app/history");
  revalidatePath(`/app/workouts/${workout.id}`);
  revalidatePath("/app");
  return { ok: true };
}

export async function sendMessage(memberId: string, body: string): Promise<ActionResult> {
  const parsed = messageSchema.safeParse({ memberId, body });
  if (!parsed.success) return { error: "Write a shorter message." };
  const viewer = await getViewer();
  if (!viewer) return { error: "Log in again." };
  if (viewer.blocked) {
    return { error: "Pay on Venmo to continue. Liv turns access back on after the payment." };
  }
  if (viewer.role !== "admin" && parsed.data.memberId !== viewer.id) {
    return { error: "That conversation is not available." };
  }

  const supabase = await createSupabase();
  const { error } = await supabase.from("messages").insert({
    member_id: parsed.data.memberId,
    sender_id: viewer.id,
    body: parsed.data.body,
  });
  if (error) return { error: "The message could not be sent. Wait a moment and try again." };
  revalidatePath("/admin");
  revalidatePath("/app/feedback");
  revalidatePath("/app", "layout");
  return { ok: true };
}

const circuitMigrationMessage =
  "Run supabase/migrations/20261121153000_circuits.sql in the Supabase SQL editor, then save again.";

const distanceMigrationMessage =
  "Run supabase/migrations/20261202200000_distance.sql in the Supabase SQL editor, then save again.";

type MovementInput = {
  name: string;
  trackingType: "weight_reps" | "reps" | "duration" | "distance";
  targetReps?: number;
  targetRepsLabel?: string;
  targetDurationSeconds?: number;
  targetDistanceMeters?: number;
};

function prepareExercise<T extends { movements?: MovementInput[] }>(exercise: T) {
  const movements = (exercise.movements ?? [])
    .map((movement) => ({
      ...movement,
      name: movement.name.trim(),
      targetRepsLabel: movement.targetRepsLabel?.trim() || undefined,
    }))
    .filter((movement) => movement.name);
  if (movements.length === 1) return { error: "A circuit needs 2 or 3 movements." };
  if (movements.length > 3) return { error: "A circuit can include up to 3 movements." };
  if (!movements.length) {
    const plain = exercise as T & { trackingType?: string; targetDistanceMeters?: number };
    if (plain.trackingType === "distance" && !plain.targetDistanceMeters) {
      return { error: "Add a distance in meters." };
    }
    return { exercise, movements: [] as MovementInput[] };
  }
  for (const movement of movements) {
    if (movement.trackingType === "duration") {
      if (!movement.targetDurationSeconds) return { error: `Add a time for ${movement.name}.` };
    } else if (movement.trackingType === "distance") {
      if (!movement.targetDistanceMeters) return { error: `Add a distance for ${movement.name}.` };
    } else if (!movement.targetReps && !movement.targetRepsLabel) {
      return { error: `Add a rep target for ${movement.name}.` };
    }
  }
  const first = movements[0];
  return {
    exercise: {
      ...exercise,
      trackingType: first.trackingType,
      targetReps: first.targetReps,
      targetRepsLabel: first.targetRepsLabel,
      targetDurationSeconds: first.targetDurationSeconds,
      targetDistanceMeters: first.targetDistanceMeters,
    },
    movements,
  };
}

type SetRow = {
  session_id: string;
  workout_exercise_id: string;
  set_index: number;
  tracking_type: string;
  movement_position?: number;
  reps: number | null;
  weight_kg: number | null;
  duration_seconds: number | null;
  distance_meters?: number | null;
  skipped: boolean;
};

function sessionInputError(issues: { path: PropertyKey[] }[]) {
  const path = issues[0]?.path.map(String).join(".") ?? "";
  if (path.includes("reps")) return "Use a whole number of reps.";
  if (path.includes("weight")) return "Enter a weight from 0 up to 499.";
  if (path.includes("durationSeconds")) return "Enter the time as whole seconds.";
  if (path.includes("distanceMeters")) return "Enter the distance in meters.";
  return "The set log could not be saved.";
}

async function dataClient(role: "member" | "admin") {
  if (role === "admin") {
    try {
      return createServiceClient();
    } catch (error) {
      if (!(error instanceof ConfigError)) throw error;
    }
  }
  return createSupabase();
}

async function readSessionSets(
  supabase: Awaited<ReturnType<typeof dataClient>>,
  sessionId: string,
) {
  const queries = [
    "workout_exercise_id, set_index, tracking_type, movement_position, reps, weight_kg, duration_seconds, distance_meters, skipped",
    "workout_exercise_id, set_index, tracking_type, movement_position, reps, weight_kg, duration_seconds, skipped",
    "workout_exercise_id, set_index, tracking_type, reps, weight_kg, duration_seconds, skipped",
  ];
  let data: Record<string, unknown>[] | null = null;
  let error: { code?: string; message?: string } | null = null;
  for (const columns of queries) {
    const result = await supabase.from("session_sets").select(columns).eq("session_id", sessionId);
    data = result.data as Record<string, unknown>[] | null;
    error = result.error;
    if (!error) break;
    if (!columnMissing(error, "distance_meters") && !columnMissing(error, "movement_position")) break;
  }
  if (error) return { error, rows: [] as SetRow[] };
  return {
    error: null,
    rows: (data ?? []).map((row) => ({
      session_id: sessionId,
      workout_exercise_id: String(row.workout_exercise_id),
      set_index: Number(row.set_index),
      tracking_type: String(row.tracking_type),
      movement_position: row.movement_position == null ? undefined : Number(row.movement_position),
      reps: row.reps == null ? null : Number(row.reps),
      weight_kg: row.weight_kg == null ? null : Number(row.weight_kg),
      duration_seconds: row.duration_seconds == null ? null : Number(row.duration_seconds),
      distance_meters:
        "distance_meters" in row
          ? row.distance_meters == null
            ? null
            : Number(row.distance_meters)
          : undefined,
      skipped: Boolean(row.skipped),
    })),
  };
}

function omitColumn<T extends object, K extends keyof T>(row: T, key: K) {
  const next = { ...row };
  delete next[key];
  return next;
}

async function insertSessionSets(
  supabase: Awaited<ReturnType<typeof dataClient>>,
  rows: SetRow[],
) {
  if (!rows.length) return null;
  const { error } = await supabase.from("session_sets").insert(rows);
  if (error && columnMissing(error, "movement_position")) {
    if (rows.some((row) => (row.movement_position ?? 1) > 1)) return circuitMigrationMessage;
    const plain = rows.map((row) => omitColumn(row, "movement_position"));
    const retry = await supabase.from("session_sets").insert(plain);
    if (retry.error && columnMissing(retry.error, "distance_meters")) {
      if (plain.some((row) => row.distance_meters != null)) return distanceMigrationMessage;
      const withoutDistance = plain.map((row) => omitColumn(row, "distance_meters"));
      const again = await supabase.from("session_sets").insert(withoutDistance);
      if (again.error) return "The set log could not be saved.";
      return null;
    }
    if (retry.error?.code === "23514") return distanceMigrationMessage;
    if (retry.error) return "The set log could not be saved.";
    return null;
  }
  if (error && columnMissing(error, "distance_meters")) {
    if (rows.some((row) => row.distance_meters != null)) return distanceMigrationMessage;
    const plain = rows.map((row) => omitColumn(row, "distance_meters"));
    const retry = await supabase.from("session_sets").insert(plain);
    if (retry.error) return "The set log could not be saved.";
    return null;
  }
  if (error?.code === "23505") return circuitMigrationMessage;
  if (error?.code === "23514") return distanceMigrationMessage;
  if (error) return "The set log could not be saved.";
  return null;
}

function columnMissing(error: { code?: string; message?: string }, column: string) {
  return (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    (error.message ?? "").includes(column)
  );
}

async function saveCircuitMovements(
  supabase: Awaited<ReturnType<typeof createSupabase>>,
  exerciseId: string,
  movements: MovementInput[],
) {
  const { error: deleteError } = await supabase
    .from("circuit_movements")
    .delete()
    .eq("workout_exercise_id", exerciseId);
  if (deleteError) {
    const missing =
      deleteError.code === "42P01" ||
      deleteError.code === "PGRST205" ||
      (deleteError.message ?? "").includes("circuit_movements");
    if (missing) return movements.length ? circuitMigrationMessage : null;
    return "The circuit could not be saved.";
  }
  if (!movements.length) return null;
  const rows = movements.map((movement, index) => ({
    id: newId(movement.name, "move"),
    workout_exercise_id: exerciseId,
    position: index + 1,
    name: movement.name,
    tracking_type: movement.trackingType,
    target_reps: movement.trackingType === "duration" || movement.trackingType === "distance"
      ? null
      : (movement.targetReps ?? null),
    target_reps_label:
      movement.trackingType === "duration" || movement.trackingType === "distance"
        ? null
        : (movement.targetRepsLabel ?? null),
    target_duration_seconds:
      movement.trackingType === "duration" ? (movement.targetDurationSeconds ?? 45) : null,
    target_distance_meters:
      movement.trackingType === "distance" ? (movement.targetDistanceMeters ?? null) : null,
  }));
  const { error } = await supabase.from("circuit_movements").insert(rows);
  if (error && columnMissing(error, "target_distance_meters")) {
    if (rows.some((row) => row.tracking_type === "distance")) return distanceMigrationMessage;
    const plain = rows.map(({ target_distance_meters: _distance, ...row }) => row);
    const retry = await supabase.from("circuit_movements").insert(plain);
    if (retry.error) return "The circuit could not be saved.";
    return null;
  }
  if (error?.code === "23514" && rows.some((row) => row.tracking_type === "distance")) {
    return distanceMigrationMessage;
  }
  if (error) return "The circuit could not be saved.";
  return null;
}

function storedReps(exercise: {
  trackingType: "weight_reps" | "reps" | "duration" | "distance";
  targetReps?: number;
  targetRepsLabel?: string;
}):
  | { error: string }
  | { target_reps: number | null; target_reps_label: string | null } {
  if (exercise.trackingType === "duration" || exercise.trackingType === "distance") {
    return { target_reps: null, target_reps_label: null };
  }
  const normalized = normalizeRepTarget(
    exercise.targetRepsLabel ?? "",
    exercise.targetReps,
  );
  if ("error" in normalized) return normalized;
  return {
    target_reps: normalized.targetReps ?? exercise.targetReps ?? 8,
    target_reps_label: normalized.targetRepsLabel ?? null,
  };
}

export async function createWorkout(input: unknown): Promise<ActionResult & { workoutId?: string; exerciseIds?: string[] }> {
  const parsed = workoutDraftSchema.safeParse(input);
  if (!parsed.success) return { error: "Check the workout name and each exercise." };
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "admin") return { error: "Only Liv can add workouts." };

  const supabase = await createSupabase();
  const workoutId = newId(parsed.data.title, "workout");
  if (parsed.data.phaseId) {
    const { data: phase } = await supabase
      .from("phases")
      .select("id, program_id")
      .eq("id", parsed.data.phaseId)
      .maybeSingle();
    if (!phase || phase.program_id !== parsed.data.programId) {
      return { error: "Choose a phase from this program." };
    }
  }

  const exerciseReps: { target_reps: number | null; target_reps_label: string | null }[] = [];
  const preparedExercises = [];
  for (const exercise of parsed.data.exercises) {
    const prepared = prepareExercise(exercise);
    if ("error" in prepared) return prepared;
    const reps = storedReps(prepared.exercise);
    if ("error" in reps) return { error: reps.error };
    preparedExercises.push(prepared);
    exerciseReps.push(reps);
  }

  const { data: lastWorkout } = await supabase
    .from("workouts")
    .select("position")
    .eq("program_id", parsed.data.programId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const position = (lastWorkout?.position ?? -1) + 1;

  const { error: workoutError } = await supabase.from("workouts").insert({
    id: workoutId,
    program_id: parsed.data.programId,
    title: parsed.data.title,
    summary: parsed.data.summary || "Added by Liv.",
    warmup: parsed.data.warmup?.trim() || null,
    published: true,
    position,
    phase_id: parsed.data.phaseId ?? null,
  });
  if (workoutError && columnMissing(workoutError, "warmup") && parsed.data.warmup?.trim()) {
    return { error: warmupMigrationMessage };
  }
  if (workoutError && columnMissing(workoutError, "warmup")) {
    const retry = await supabase.from("workouts").insert({
      id: workoutId,
      program_id: parsed.data.programId,
      title: parsed.data.title,
      summary: parsed.data.summary || "Added by Liv.",
      published: true,
      position,
      phase_id: parsed.data.phaseId ?? null,
    });
    if (retry.error) return { error: "The workout could not be created." };
  } else if (workoutError) {
    return { error: "The workout could not be created." };
  }

  const exerciseIds: string[] = [];
  for (const [index, prepared] of preparedExercises.entries()) {
    const exercise = prepared.exercise;
    const exerciseId = newId(exercise.name, "exercise");
    exerciseIds.push(exerciseId);
    const { error: exerciseError } = await supabase.from("exercises").insert({
      id: exerciseId,
      name: exercise.name,
      coaching: exercise.coaching,
      published: true,
    });
    if (exerciseError) return { error: "An exercise could not be created." };
    const reps = exerciseReps[index];
    if (!reps) return { error: "Check the rep target." };
    const fields = {
      id: exerciseId,
      workout_id: workoutId,
      exercise_id: exerciseId,
      position: index,
      cue: exercise.cue || null,
      tracking_type: exercise.trackingType,
      sets: exercise.sets,
      target_reps: reps.target_reps,
      target_reps_label: reps.target_reps_label,
      target_duration_seconds:
        exercise.trackingType === "duration" ? exercise.targetDurationSeconds ?? 45 : null,
      target_distance_meters:
        exercise.trackingType === "distance" ? exercise.targetDistanceMeters ?? null : null,
      rest_seconds: exercise.restSeconds,
    };
    let { error: linkError } = await supabase.from("workout_exercises").insert(fields);
    if (linkError && columnMissing(linkError, "target_distance_meters")) {
      if (exercise.trackingType === "distance") return { error: distanceMigrationMessage };
      const { target_distance_meters: _distance, ...plain } = fields;
      const retry = await supabase.from("workout_exercises").insert(plain);
      linkError = retry.error;
    }
    if (linkError?.code === "23514" && exercise.trackingType === "distance") {
      return { error: distanceMigrationMessage };
    }
    if (linkError) return { error: "An exercise could not be added to the workout." };
    const circuitError = await saveCircuitMovements(supabase, exerciseId, prepared.movements);
    if (circuitError) {
      await supabase.from("workout_exercises").delete().in("id", exerciseIds);
      await supabase.from("exercises").delete().in("id", exerciseIds);
      await supabase.from("workouts").delete().eq("id", workoutId);
      return { error: circuitError };
    }
  }

  revalidatePath("/admin");
  revalidatePath("/app/programs");
  revalidatePath("/app");
  return { ok: true, workoutId, exerciseIds };
}

const warmupMigrationMessage =
  "Run supabase/migrations/20261121170000_workout_warmup.sql in the Supabase SQL editor, then save again.";

export async function saveWorkoutWarmup(
  workoutId: string,
  warmup: string,
): Promise<ActionResult> {
  const parsed = workoutWarmupSchema.safeParse({ workoutId, warmup });
  if (!parsed.success) return { error: "The warmup needs to be 2,000 characters or fewer." };
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "admin") return { error: "Only Liv can edit the warmup." };

  const supabase = await createSupabase();
  const { data, error } = await supabase
    .from("workouts")
    .update({ warmup: parsed.data.warmup || null })
    .eq("id", parsed.data.workoutId)
    .select("id")
    .maybeSingle();
  if (error && columnMissing(error, "warmup")) return { error: warmupMigrationMessage };
  if (error || !data) return { error: "The warmup could not be saved." };

  revalidatePath("/admin");
  revalidatePath("/app");
  revalidatePath("/app/programs");
  revalidatePath(`/app/workouts/${parsed.data.workoutId}`);
  return { ok: true };
}

export async function renameWorkout(workoutId: string, title: string): Promise<ActionResult> {
  const parsed = workoutRenameSchema.safeParse({ workoutId, title });
  if (!parsed.success) return { error: "Check the workout name." };
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "admin") return { error: "Only Liv can rename workouts." };

  const supabase = await createSupabase();
  const { data, error } = await supabase
    .from("workouts")
    .update({ title: parsed.data.title })
    .eq("id", parsed.data.workoutId)
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: "The workout name could not be saved." };

  revalidatePath("/admin");
  revalidatePath("/app");
  revalidatePath("/app/programs");
  revalidatePath(`/app/workouts/${parsed.data.workoutId}`);
  return { ok: true };
}

export async function reorderWorkouts(
  programId: string,
  workoutIds: string[],
): Promise<ActionResult> {
  const parsed = workoutOrderSchema.safeParse({ programId, workoutIds });
  if (!parsed.success) return { error: "That order could not be saved." };
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "admin") return { error: "Only Liv can reorder workouts." };

  const unique = new Set(parsed.data.workoutIds);
  if (unique.size !== parsed.data.workoutIds.length) {
    return { error: "That order could not be saved." };
  }

  const supabase = await createSupabase();
  const { data: rows, error: readError } = await supabase
    .from("workouts")
    .select("id")
    .eq("program_id", parsed.data.programId);
  if (readError || !rows) return { error: "The order could not be saved." };
  const existing = new Set(rows.map((row) => row.id));
  if (
    existing.size !== parsed.data.workoutIds.length ||
    parsed.data.workoutIds.some((id) => !existing.has(id))
  ) {
    return { error: "The order could not be saved." };
  }

  for (const [index, id] of parsed.data.workoutIds.entries()) {
    const { error } = await supabase.from("workouts").update({ position: index }).eq("id", id);
    if (error) return { error: "The order could not be saved." };
  }

  revalidatePath("/admin");
  revalidatePath("/app");
  revalidatePath("/app/programs");
  return { ok: true };
}

export async function assignWorkoutPhase(
  workoutId: string,
  phaseId: string | null,
): Promise<ActionResult> {
  const parsed = phaseAssignSchema.safeParse({ workoutId, phaseId });
  if (!parsed.success) return { error: "That phase could not be saved." };
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "admin") return { error: "Only Liv can assign phases." };

  const supabase = await createSupabase();
  const { data: workout } = await supabase
    .from("workouts")
    .select("id, program_id")
    .eq("id", parsed.data.workoutId)
    .maybeSingle();
  if (!workout) return { error: "That workout was not found." };

  if (parsed.data.phaseId) {
    const { data: phase } = await supabase
      .from("phases")
      .select("id, program_id")
      .eq("id", parsed.data.phaseId)
      .maybeSingle();
    if (!phase || phase.program_id !== workout.program_id) {
      return { error: "Choose a phase from this program." };
    }
  }

  const { error } = await supabase
    .from("workouts")
    .update({ phase_id: parsed.data.phaseId })
    .eq("id", workout.id);
  if (error) return { error: "The phase could not be saved." };
  revalidatePath("/admin");
  revalidatePath("/app");
  revalidatePath("/app/programs");
  revalidatePath(`/app/workouts/${workout.id}`);
  return { ok: true };
}

export async function addExercise(
  input: unknown,
): Promise<ActionResult & { exerciseId?: string }> {
  const parsed = exerciseCreateSchema.safeParse(input);
  if (!parsed.success) return { error: "Check the exercise details." };
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "admin") return { error: "Only Liv can add exercises." };
  const prepared = prepareExercise(parsed.data);
  if ("error" in prepared) return prepared;
  const reps = storedReps(prepared.exercise);
  if ("error" in reps) return { error: reps.error };

  const supabase = await createSupabase();
  const { data: workout } = await supabase
    .from("workouts")
    .select("id")
    .eq("id", prepared.exercise.workoutId)
    .maybeSingle();
  if (!workout) return { error: "That workout was not found." };

  const { data: last } = await supabase
    .from("workout_exercises")
    .select("position")
    .eq("workout_id", workout.id)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();

  const exerciseId = newId(prepared.exercise.name, "exercise");
  const { error: exerciseError } = await supabase.from("exercises").insert({
    id: exerciseId,
    name: prepared.exercise.name,
    coaching: prepared.exercise.coaching,
    published: prepared.exercise.published,
  });
  if (exerciseError) return { error: "The exercise could not be created." };

  const fields = {
    id: exerciseId,
    workout_id: workout.id,
    exercise_id: exerciseId,
    position: (last?.position ?? -1) + 1,
    cue: prepared.exercise.cue || null,
    tracking_type: prepared.exercise.trackingType,
    sets: prepared.exercise.sets,
    target_reps: reps.target_reps,
    target_reps_label: reps.target_reps_label,
    target_duration_seconds:
      prepared.exercise.trackingType === "duration"
        ? prepared.exercise.targetDurationSeconds ?? 45
        : null,
    target_distance_meters:
      prepared.exercise.trackingType === "distance"
        ? prepared.exercise.targetDistanceMeters ?? null
        : null,
    rest_seconds: prepared.exercise.restSeconds,
  };
  let { error: linkError } = await supabase.from("workout_exercises").insert(fields);
  if (linkError && columnMissing(linkError, "target_distance_meters")) {
    if (prepared.exercise.trackingType === "distance") {
      await supabase.from("exercises").delete().eq("id", exerciseId);
      return { error: distanceMigrationMessage };
    }
    const { target_distance_meters: _distance, ...plain } = fields;
    const retry = await supabase.from("workout_exercises").insert(plain);
    linkError = retry.error;
  }
  if (linkError?.code === "23514" && prepared.exercise.trackingType === "distance") {
    await supabase.from("exercises").delete().eq("id", exerciseId);
    return { error: distanceMigrationMessage };
  }
  if (linkError) {
    await supabase.from("exercises").delete().eq("id", exerciseId);
    return { error: "The exercise could not be added to the workout." };
  }
  const circuitError = await saveCircuitMovements(supabase, exerciseId, prepared.movements);
  if (circuitError) {
    await supabase.from("workout_exercises").delete().eq("id", exerciseId);
    await supabase.from("exercises").delete().eq("id", exerciseId);
    return { error: circuitError };
  }

  revalidatePath("/admin");
  revalidatePath("/app/programs");
  revalidatePath(`/app/workouts/${workout.id}`);
  return { ok: true, exerciseId };
}

export async function updateExercise(input: unknown): Promise<ActionResult> {
  const parsed = exerciseUpdateSchema.safeParse(input);
  if (!parsed.success) return { error: "Check the exercise details." };
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "admin") return { error: "Only Liv can edit workouts." };

  const prepared = prepareExercise(parsed.data);
  if ("error" in prepared) return prepared;
  const reps = storedReps(prepared.exercise);
  if ("error" in reps) return { error: reps.error };

  const supabase = await createSupabase();
  const { error: exerciseError } = await supabase
    .from("exercises")
    .update({
      name: prepared.exercise.name,
      coaching: prepared.exercise.coaching,
      published: prepared.exercise.published,
    })
    .eq("id", prepared.exercise.exerciseId);
  if (exerciseError) return { error: "The exercise could not be saved." };

  const { data: link } = await supabase
    .from("workout_exercises")
    .select("workout_id")
    .eq("id", prepared.exercise.exerciseId)
    .maybeSingle();
  const fields = {
    cue: prepared.exercise.cue || null,
    tracking_type: prepared.exercise.trackingType,
    sets: prepared.exercise.sets,
    target_reps: reps.target_reps,
    target_reps_label: reps.target_reps_label,
    target_duration_seconds:
      prepared.exercise.trackingType === "duration"
        ? prepared.exercise.targetDurationSeconds ?? 45
        : null,
    target_distance_meters:
      prepared.exercise.trackingType === "distance"
        ? prepared.exercise.targetDistanceMeters ?? null
        : null,
    rest_seconds: prepared.exercise.restSeconds,
  };
  let { error: linkError } = await supabase
    .from("workout_exercises")
    .update(fields)
    .eq("id", prepared.exercise.exerciseId);
  if (linkError && columnMissing(linkError, "target_distance_meters")) {
    if (prepared.exercise.trackingType === "distance") return { error: distanceMigrationMessage };
    const { target_distance_meters: _distance, ...plain } = fields;
    const retry = await supabase
      .from("workout_exercises")
      .update(plain)
      .eq("id", prepared.exercise.exerciseId);
    linkError = retry.error;
  }
  if (linkError?.code === "23514" && prepared.exercise.trackingType === "distance") {
    return { error: distanceMigrationMessage };
  }
  if (linkError) return { error: "The prescription could not be saved." };
  const circuitError = await saveCircuitMovements(
    supabase,
    prepared.exercise.exerciseId,
    prepared.movements,
  );
  if (circuitError) return { error: circuitError };
  revalidatePath("/admin");
  revalidatePath("/app/programs");
  if (link?.workout_id) revalidatePath(`/app/workouts/${link.workout_id}`);
  return { ok: true };
}

const storedVideoPath = /^[a-z0-9-]{1,80}\/[0-9a-f-]{36}$/;

export async function attachExerciseVideo(exerciseId: string, path: string): Promise<ActionResult> {
  const id = videoIdSchema.safeParse(exerciseId);
  if (!id.success || !storedVideoPath.test(path) || !path.startsWith(`${id.data}/`)) {
    return { error: "That exercise was not found." };
  }
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "admin") return { error: "Only Liv can upload videos." };

  const supabase = await createSupabase();
  const { data: existing } = await supabase
    .from("exercises")
    .select("video_path")
    .eq("id", id.data)
    .maybeSingle();
  if (!existing) return { error: "That exercise was not found." };

  const { error: updateError } = await supabase
    .from("exercises")
    .update({ video_path: path })
    .eq("id", id.data);
  if (updateError) return { error: "The video could not be attached." };

  if (existing.video_path && existing.video_path !== path) {
    await supabase.storage.from("exercise-videos").remove([existing.video_path]);
  }
  revalidatePath("/admin");
  revalidatePath("/app");
  return { ok: true };
}

async function removeWorkout(admin: ServiceClient, workoutId: string) {
  const { data: links, error: linkReadError } = await admin
    .from("workout_exercises")
    .select("id, exercise_id")
    .eq("workout_id", workoutId);
  if (linkReadError) return "The workout could not be deleted.";
  const linkIds = (links ?? []).map((link) => link.id);
  const exerciseIds = [...new Set((links ?? []).map((link) => link.exercise_id))];

  if (linkIds.length) {
    const { error: setError } = await admin
      .from("session_sets")
      .delete()
      .in("workout_exercise_id", linkIds);
    if (setError) return "The workout could not be deleted.";
  }

  const { error: sessionError } = await admin
    .from("workout_sessions")
    .delete()
    .eq("workout_id", workoutId);
  if (sessionError) return "The workout could not be deleted.";

  if (linkIds.length) {
    const { error } = await admin.from("workout_exercises").delete().in("id", linkIds);
    if (error) return "The workout could not be deleted.";
  }

  if (exerciseIds.length) {
    const { data: stillUsed } = await admin
      .from("workout_exercises")
      .select("exercise_id")
      .in("exercise_id", exerciseIds);
    const used = new Set((stillUsed ?? []).map((row) => row.exercise_id));
    const removable = exerciseIds.filter((exerciseId) => !used.has(exerciseId));
    if (removable.length) {
      const { data: clips } = await admin
        .from("exercises")
        .select("video_path")
        .in("id", removable);
      const paths = (clips ?? [])
        .map((clip) => clip.video_path)
        .filter((path): path is string => Boolean(path));
      const { error } = await admin.from("exercises").delete().in("id", removable);
      if (error) return "The workout could not be deleted.";
      if (paths.length) await admin.storage.from("exercise-videos").remove(paths);
    }
  }

  const { error: workoutError } = await admin.from("workouts").delete().eq("id", workoutId);
  if (workoutError) return "The workout could not be deleted.";
  return null;
}

export async function deleteWorkout(workoutId: string): Promise<ActionResult> {
  if (!/^[a-z0-9-]{1,64}$/.test(workoutId)) return { error: "That workout was not found." };
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "admin") return { error: "Only Liv can delete workouts." };

  let admin;
  try {
    admin = createServiceClient();
  } catch (error) {
    if (error instanceof ConfigError) return { error: "Deleting workouts is not configured yet." };
    throw error;
  }

  const { data: workout } = await admin
    .from("workouts")
    .select("id")
    .eq("id", workoutId)
    .maybeSingle();
  if (!workout) return { error: "That workout was not found." };

  const removed = await removeWorkout(admin, workout.id);
  if (removed) return { error: removed };

  revalidatePath("/admin");
  revalidatePath("/app");
  revalidatePath("/app/programs");
  revalidatePath(`/app/workouts/${workout.id}`);
  return { ok: true };
}

export async function deleteProgram(programId: string): Promise<ActionResult> {
  if (!/^[a-z0-9-]{1,64}$/.test(programId)) return { error: "That program was not found." };
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "admin") return { error: "Only Liv can delete programs." };

  let admin;
  try {
    admin = createServiceClient();
  } catch (error) {
    if (error instanceof ConfigError) return { error: "Deleting programs is not configured yet." };
    throw error;
  }

  const { data: program } = await admin
    .from("programs")
    .select("id")
    .eq("id", programId)
    .maybeSingle();
  if (!program) return { error: "That program was not found." };

  const { data: workouts, error: workoutReadError } = await admin
    .from("workouts")
    .select("id")
    .eq("program_id", program.id);
  if (workoutReadError) return { error: "The program could not be deleted." };

  for (const workout of workouts ?? []) {
    const removed = await removeWorkout(admin, workout.id);
    if (removed) return { error: "The program could not be deleted." };
    revalidatePath(`/app/workouts/${workout.id}`);
  }

  const { error: phaseError } = await admin.from("phases").delete().eq("program_id", program.id);
  if (phaseError) return { error: "The program could not be deleted." };

  const { error: programError } = await admin.from("programs").delete().eq("id", program.id);
  if (programError) return { error: "The program could not be deleted." };

  revalidatePath("/");
  revalidatePath("/admin");
  revalidatePath("/app");
  revalidatePath("/app/programs");
  revalidatePath(`/app/programs/${program.id}`);
  return { ok: true };
}

export async function deleteAccount(formData: FormData): Promise<ActionResult> {
  if (formData.get("confirm") !== "DELETE") {
    return { error: "Type DELETE to confirm." };
  }
  const viewer = await getViewer();
  if (!viewer) return { error: "Log in again." };

  try {
    const admin = createServiceClient();
    const { error } = await admin.auth.admin.deleteUser(viewer.id);
    if (error) return { error: "The account could not be deleted." };
  } catch (error) {
    if (error instanceof ConfigError) {
      return { error: "Account deletion is not configured yet." };
    }
    throw error;
  }

  const supabase = await createSupabase();
  await supabase.auth.signOut();
  redirect("/");
}

const qrContentType = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
} as const;

type ServiceClient = ReturnType<typeof createServiceClient>;

function authToken(value: string) {
  return value.length >= 20 && value.length <= 8192 && !/[\s"'<>]/.test(value);
}

async function qrKind(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "png" as const;
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg" as const;
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp" as const;
  }
  return null;
}

export async function pinLandingExercise(exerciseId: string): Promise<ActionResult> {
  const parsed = videoIdSchema.safeParse(exerciseId);
  if (!parsed.success) return { error: "That exercise could not be pinned." };
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "admin") return { error: "Only Liv can pin the landing page." };

  let admin;
  try {
    admin = createServiceClient();
  } catch {
    return { error: "The landing page could not be updated." };
  }

  const { data: link } = await admin
    .from("workout_exercises")
    .select("id, exercises(published, video_path)")
    .eq("id", parsed.data)
    .maybeSingle();
  const exercise = Array.isArray(link?.exercises) ? link.exercises[0] : link?.exercises;
  if (!link || !exercise) return { error: "That exercise was not found." };
  if (!exercise.published) return { error: "Publish the exercise before pinning it." };
  if (!exercise.video_path) return { error: "Add a demo video before pinning this exercise." };

  const problem = await storeLandingPin(admin, parsed.data);
  if (problem) return { error: problem };

  revalidatePath("/");
  revalidatePath("/admin");
  return { ok: true };
}

export async function saveVenmoSettings(formData: FormData): Promise<ActionResult> {
  const parsed = parseVenmoUsername(String(formData.get("username") ?? ""));
  if ("error" in parsed) return parsed;
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "admin") return { error: "Only Liv can save Venmo details." };

  const file = formData.get("qr");
  const remove = formData.get("removeQr") === "yes";
  let upload: { path: string; body: File; contentType: string } | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_QR_BYTES) {
      return { error: "Use a PNG, JPEG, or WebP image under 2 MB." };
    }
    const kind = await qrKind(file);
    if (!kind) return { error: "Use a PNG, JPEG, or WebP image under 2 MB." };
    upload = {
      path: `${crypto.randomUUID()}.${kind}`,
      body: file,
      contentType: qrContentType[kind],
    };
  }

  const supabase = await createSupabase();
  const { data: current, error: readError } = await supabase
    .from("payment_settings")
    .select("qr_path")
    .eq("id", 1)
    .maybeSingle();
  if (readError || !current) return { error: "Venmo details could not be saved." };

  if (upload) {
    const { error: uploadError } = await supabase.storage
      .from("payment-qr")
      .upload(upload.path, upload.body, { contentType: upload.contentType, upsert: false });
    if (uploadError) return { error: "The QR image could not be uploaded." };
  }

  const nextPath = upload ? upload.path : remove ? null : current.qr_path;
  const { error: updateError } = await supabase
    .from("payment_settings")
    .update({
      venmo_username: parsed.username,
      qr_path: nextPath,
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1);
  if (updateError) {
    if (upload) await supabase.storage.from("payment-qr").remove([upload.path]);
    return { error: "Venmo details could not be saved." };
  }

  if (current.qr_path && current.qr_path !== nextPath) {
    await supabase.storage.from("payment-qr").remove([current.qr_path]);
  }

  revalidatePath("/admin");
  revalidatePath("/pay");
  revalidatePath("/app/account");
  return { ok: true };
}

export async function inviteMember(formData: FormData): Promise<ActionResult> {
  const parsed = inviteEmailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { error: "Enter a valid email." };
  if (formData.get("paid") !== "yes") {
    return { error: "Confirm the Venmo payment before sending an invite." };
  }
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "admin") return { error: "Only Liv can send invites." };

  let admin: ServiceClient;
  try {
    admin = createServiceClient();
  } catch (error) {
    if (error instanceof ConfigError) return { error: "Invites are not configured yet." };
    throw error;
  }

  const email = parsed.data;
  const existingId = await memberIdForEmail(admin, email);
  if (existingId) return grantExistingMember(admin, email, existingId, viewer.id);

  const origin = siteOrigin((await headers()).get("origin"));
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: `${origin}/auth/callback?next=/reset`,
  });
  if (error || !data.user) {
    if (error && alreadyRegistered(error.message)) {
      const id = await memberIdForEmail(admin, email);
      if (id) return grantExistingMember(admin, email, id, viewer.id);
    }
    return { error: "The invite could not be sent." };
  }

  if (!(await activateMembership(admin, data.user.id))) {
    return { error: "The membership could not be updated." };
  }
  if (!(await recordInvite(email, viewer.id, "invited"))) {
    return { error: "The invite could not be saved." };
  }
  revalidatePath("/admin");
  return {
    ok: true,
    message: "Invite sent. They get an email to set a password. Membership is active.",
  };
}

export async function updateSaleAmount(email: string, amount: number): Promise<ActionResult> {
  const parsed = saleAmountSchema.safeParse({ email, amount });
  if (!parsed.success) return { error: "Enter a dollar amount." };
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "admin") return { error: "Only Liv can edit sales." };

  const supabase = await createSupabase();
  const { error } = await supabase
    .from("invites")
    .update({ amount_cents: Math.round(parsed.data.amount * 100) })
    .eq("email", parsed.data.email);
  if (error) {
    if (columnMissing(error, "amount_cents")) {
      return { error: "Run the sales migration, then edit the amount again." };
    }
    return { error: "The amount could not be saved." };
  }
  revalidatePath("/admin");
  return { ok: true };
}

export async function addExpense(input: {
  name: string;
  amount: number;
  spentOn: string;
}): Promise<ActionResult> {
  const parsed = expenseSchema.safeParse(input);
  if (!parsed.success) return { error: "Check the expense name, amount, and date." };
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "admin") return { error: "Only Liv can add expenses." };

  const cents = Math.round(parsed.data.amount * 100);
  const supabase = await createSupabase();
  const inserted = await supabase.from("expenses").insert({
    name: parsed.data.name,
    amount_cents: cents,
    spent_on: parsed.data.spentOn,
  });
  if (!inserted.error) {
    revalidatePath("/admin");
    return { ok: true };
  }
  if (!relationMissing(inserted.error)) return { error: "The expense could not be saved." };

  try {
    const store = await readExpenseStore();
    store.expenses.unshift({
      id: crypto.randomUUID(),
      name: parsed.data.name,
      amount_cents: cents,
      spent_on: parsed.data.spentOn,
    });
    const stored = await writeExpenseStore(store);
    if (stored) return { error: stored };
  } catch (error) {
    if (error instanceof ConfigError) return { error: "Saving expenses is not configured yet." };
    throw error;
  }
  revalidatePath("/admin");
  return { ok: true };
}

export async function deleteExpense(expenseId: string): Promise<ActionResult> {
  if (!/^[0-9a-f-]{36}$/.test(expenseId)) return { error: "That expense was not found." };
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "admin") return { error: "Only Liv can delete expenses." };

  const supabase = await createSupabase();
  const removed = await supabase.from("expenses").delete().eq("id", expenseId).select("id");
  if (!removed.error) {
    if (!removed.data?.length) return { error: "That expense was not found." };
    revalidatePath("/admin");
    return { ok: true };
  }
  if (!relationMissing(removed.error)) return { error: "The expense could not be deleted." };

  try {
    const store = await readExpenseStore();
    const next = store.expenses.filter((expense) => expense.id !== expenseId);
    if (next.length === store.expenses.length) return { error: "That expense was not found." };
    store.expenses = next;
    const stored = await writeExpenseStore(store);
    if (stored) return { error: "The expense could not be deleted." };
  } catch (error) {
    if (error instanceof ConfigError) return { error: "Saving expenses is not configured yet." };
    throw error;
  }
  revalidatePath("/admin");
  return { ok: true };
}

export async function updateRecurringExpense(id: string, amount: number): Promise<ActionResult> {
  const parsed = recurringExpenseSchema.safeParse({ id, amount });
  if (!parsed.success) return { error: "Enter a dollar amount." };
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "admin") return { error: "Only Liv can edit expenses." };

  const cents = Math.round(parsed.data.amount * 100);
  const supabase = await createSupabase();
  const updated = await supabase
    .from("expense_rules")
    .update({ amount_cents: cents })
    .eq("id", parsed.data.id)
    .select("id");
  if (!updated.error) {
    if (!updated.data?.length) return { error: "That expense was not found." };
    revalidatePath("/admin");
    return { ok: true };
  }
  if (!relationMissing(updated.error)) return { error: "The amount could not be saved." };

  try {
    const store = await readExpenseStore();
    const rule = store.recurring.find((item) => item.id === parsed.data.id);
    if (!rule) return { error: "That expense was not found." };
    rule.amount_cents = cents;
    const stored = await writeExpenseStore(store);
    if (stored) return { error: "The amount could not be saved." };
  } catch (error) {
    if (error instanceof ConfigError) return { error: "Saving expenses is not configured yet." };
    throw error;
  }
  revalidatePath("/admin");
  return { ok: true };
}

function relationMissing(error: { code?: string }) {
  return error.code === "42P01" || error.code === "PGRST205";
}

export async function acceptInviteSession(
  accessToken: string,
  refreshToken: string,
): Promise<ActionResult> {
  if (!authToken(accessToken) || !authToken(refreshToken)) {
    return { error: "This link could not be opened. Ask Liv to send it again." };
  }
  try {
    const supabase = await createSupabase();
    const { error } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (error) return { error: "This link could not be opened. Ask Liv to send it again." };
  } catch (error) {
    if (error instanceof ConfigError) return { error: "Accounts are not configured yet." };
    throw error;
  }
  return { ok: true };
}

async function grantExistingMember(
  admin: ServiceClient,
  email: string,
  userId: string,
  invitedBy: string,
): Promise<ActionResult> {
  if (!(await activateMembership(admin, userId))) {
    return { error: "The membership could not be updated." };
  }
  if (!(await recordInvite(email, invitedBy, "already_had_account"))) {
    return { error: "The invite could not be saved." };
  }
  revalidatePath("/admin");
  return { ok: true, message: "They already have an account. Membership is active." };
}

async function memberIdForEmail(admin: ServiceClient, email: string) {
  const { data: profiles, error } = await admin
    .from("profiles")
    .select("id")
    .eq("email", email)
    .limit(1);
  const profileId = profiles?.[0]?.id;
  if (!error && typeof profileId === "string") return profileId;

  const { data: authId, error: lookupError } = await admin.rpc("user_id_by_email", {
    target: email,
  });
  if (lookupError || typeof authId !== "string" || !authId) return null;
  return authId;
}

async function activateMembership(admin: ServiceClient, userId: string) {
  const membership = {
    status: "active" as const,
    provider: null,
    trial_end: null,
    current_period_end: accessEndsAt(),
    updated_at: new Date().toISOString(),
  };
  const { data: existing, error: readError } = await admin
    .from("entitlements")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (readError) return false;
  if (existing) {
    const { error } = await admin.from("entitlements").update(membership).eq("user_id", userId);
    return !error;
  }
  const { error } = await admin.from("entitlements").insert({ user_id: userId, ...membership });
  return !error;
}

async function recordInvite(
  email: string,
  invitedBy: string,
  status: "invited" | "already_had_account",
) {
  const supabase = await createSupabase();
  const existing = await supabase.from("invites").select("email").eq("email", email).maybeSingle();
  if (existing.error) return false;

  const stamp = {
    invited_at: new Date().toISOString(),
    invited_by: invitedBy,
    status,
  };
  if (existing.data) {
    const { error } = await supabase.from("invites").update(stamp).eq("email", email);
    return !error;
  }

  const inserted = await supabase.from("invites").insert({
    email,
    ...stamp,
    amount_cents: membership.price * 100,
  });
  if (inserted.error && columnMissing(inserted.error, "amount_cents")) {
    const retry = await supabase.from("invites").insert({ email, ...stamp });
    return !retry.error;
  }
  return !inserted.error;
}

function alreadyRegistered(message: string) {
  return /already (been )?registered|already exists|user already/i.test(message);
}

function newId(label: string, kind: string) {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  const id = `${slug || kind}-${suffix}`;
  return id.slice(0, 64);
}
