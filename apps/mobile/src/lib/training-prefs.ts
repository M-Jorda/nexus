import { database } from '../offline/database';

const TRANSITION_REST_KEY = 'training.restBetweenExercises';

// Rest after the last set of an exercise, before the next one (Mel's choice:
// one duration for sets, another between exercises). A phone preference,
// kept in WatermelonDB's local storage — not synced. null = use the
// exercise's own rest.
export async function getTransitionRest(): Promise<number | null> {
  const raw = await database.localStorage.get<number>(TRANSITION_REST_KEY);
  return typeof raw === 'number' && raw > 0 ? raw : null;
}

export async function setTransitionRest(seconds: number | null): Promise<void> {
  if (seconds === null) {
    await database.localStorage.remove(TRANSITION_REST_KEY);
  } else {
    await database.localStorage.set(TRANSITION_REST_KEY, seconds);
  }
}

// Mel, 2026-11-11 — « je ne veux pas que toutes les sessions confondues
// partagent le même temps de repos… comme "Core strength" et "Core
// stretching" »: each session (by its name) has its own rests — between
// sets, for every exercise of it (null: each exercise's own), and between
// exercises (null: the shared one above until set). 0 is no rest at all.
// Mel, 2026-12-03 — « supprime »: no more rest between sets imposed on all
// of a session's exercises — each exercise keeps its own, every session.
// A `sets` still stored is ignored.
export interface SessionRests {
  transition: number | null;
}

const sessionKey = (name: string) =>
  `training.sessionRest.${name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')}`;

const restValue = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 3_600 ? value : null;

export async function getSessionRests(name: string): Promise<SessionRests> {
  let own: Partial<SessionRests> = {};
  try {
    const raw = await database.localStorage.get<string>(sessionKey(name));
    own = raw ? (JSON.parse(raw) as Partial<SessionRests>) : {};
  } catch {
    own = {};
  }
  const transition = 'transition' in own ? restValue(own.transition) : await getTransitionRest().catch(() => null);
  return { transition };
}

export async function setSessionRests(name: string, rests: SessionRests): Promise<void> {
  await database.localStorage.set(sessionKey(name), JSON.stringify(rests));
}

// Mel, 2026-10-06 — a duration's button counts up (compteur) or down from
// the set's duration (minuteur), per exercise. A phone preference too.
export type ClockMode = 'stopwatch' | 'timer';
const clockKey = (exerciseId: string) => `training.clock.${exerciseId}`;

export async function getClockMode(exerciseId: string): Promise<ClockMode> {
  const raw = await database.localStorage.get<string>(clockKey(exerciseId)).catch(() => null);
  return raw === 'timer' ? 'timer' : 'stopwatch';
}

export async function setClockMode(exerciseId: string, mode: ClockMode): Promise<void> {
  if (mode === 'timer') await database.localStorage.set(clockKey(exerciseId), mode);
  else await database.localStorage.remove(clockKey(exerciseId));
}

// Mel, 2026-11-02 — the ± left the sets (never an assistance in 721 of them):
// a load is a ballast, unless this exercise's ⋯ menu says assistance.
const assistKey = (exerciseId: string) => `training.assist.${exerciseId}`;

export async function getAssist(exerciseId: string): Promise<boolean> {
  return (await database.localStorage.get<string>(assistKey(exerciseId)).catch(() => null)) === '1';
}

export async function setAssist(exerciseId: string, assist: boolean): Promise<void> {
  if (assist) await database.localStorage.set(assistKey(exerciseId), '1');
  else await database.localStorage.remove(assistKey(exerciseId));
}

// Mel, 2026-12-03 — an exercise of one session (its entry): the total of
// reps it aims at (what is left shown on its line) and its EMOM interval
// (the rest runs to the next top, lib/set-plans.ts). Phone only.
export interface EntryPlan {
  totalReps: number | null;
  emomSec: number | null;
}

export const NO_ENTRY_PLAN: EntryPlan = { totalReps: null, emomSec: null };

const entryPlanKey = (entryId: string) => `training.entryPlan.${entryId}`;

const positive = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;

export async function getEntryPlan(entryId: string): Promise<EntryPlan> {
  try {
    const raw = await database.localStorage.get<string>(entryPlanKey(entryId));
    const own = raw ? (JSON.parse(raw) as Partial<EntryPlan>) : {};
    return { totalReps: positive(own.totalReps), emomSec: positive(own.emomSec) };
  } catch {
    return NO_ENTRY_PLAN;
  }
}

export async function setEntryPlan(entryId: string, patch: Partial<EntryPlan>): Promise<void> {
  const next = { ...(await getEntryPlan(entryId)), ...patch };
  if (next.totalReps === null && next.emomSec === null) await database.localStorage.remove(entryPlanKey(entryId));
  else await database.localStorage.set(entryPlanKey(entryId), JSON.stringify(next));
}

// Story 30.2 — the sections passed over in one session. Phone only.
const skippedKey = (workoutId: string) => `training.skippedSections.${workoutId}`;

export async function getSkippedSections(workoutId: string): Promise<string[]> {
  try {
    const raw = await database.localStorage.get<string>(skippedKey(workoutId));
    const own: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(own) ? own.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export async function setSkippedSections(workoutId: string, sections: readonly string[]): Promise<void> {
  if (sections.length === 0) await database.localStorage.remove(skippedKey(workoutId));
  else await database.localStorage.set(skippedKey(workoutId), JSON.stringify(sections));
}
