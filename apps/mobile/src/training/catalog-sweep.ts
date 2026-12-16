import { MUSCLES_REV } from '@nexus/types';
import { database } from '../offline/database';
import { isDeviceOnline } from '../offline/network-monitor';
import * as trainingRepo from '../offline/training-repo';
import { classifyMuscles } from './coach-ai';

// Mel, 2026-10-06 — every exercise, not only those of a session opened since,
// compared with free-exercise-db: each one matched keeps its id — its
// sessions, sets, history, rest, muscles and name — and gains the base's
// demonstration. Two of Mel's matched to the same entry: the one with
// history stays, one with no session at all is archived (never deleted, and
// never one with sessions: the AI may group two movements Mel keeps apart).
// Once a day at most, with a network.

// Mel, 2026-10-21 — v2: the AI's muscles asked again at once (MUSCLES_REV).
const LAST_KEY = 'catalog.sweep.v2.at';
const EVERY_MS = 24 * 3_600_000;
let running = false;

export async function sweepExerciseCatalog(): Promise<void> {
  if (running || !isDeviceOnline()) return;
  const last = await database.localStorage.get<number>(LAST_KEY).catch(() => null);
  if (typeof last === 'number' && Date.now() - last < EVERY_MS) return;
  running = true;
  try {
    const all = await trainingRepo.listExercises({ includeArchived: true });
    await classifyMuscles(all);
    const still = (await trainingRepo.listExercises({ includeArchived: true })).filter(
      (exercise) =>
        exercise.muscles?.catalogId === undefined ||
        (exercise.muscles.by === 'ai' && (exercise.muscles.rev ?? 1) < MUSCLES_REV),
    );
    // Something left unmatched (no network midway, the AI failed): next launch.
    if (still.length === 0) await database.localStorage.set(LAST_KEY, Date.now()).catch(() => undefined);

    const active = (await trainingRepo.listExercises()).filter((exercise) => exercise.muscles?.catalogId);
    const uses = await trainingRepo.exerciseUseCounts();
    const byEntry = new Map<string, typeof active>();
    for (const exercise of active) {
      const key = `${exercise.muscles!.catalogId}|${exercise.trackingType}`;
      byEntry.set(key, [...(byEntry.get(key) ?? []), exercise]);
    }
    for (const group of byEntry.values()) {
      if (group.length < 2) continue;
      const kept = [...group].sort(
        (a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || Number(a.isSeeded) - Number(b.isSeeded),
      )[0]!;
      for (const exercise of group) {
        if (exercise.id === kept.id || (uses.get(exercise.id) ?? 0) > 0) continue;
        await trainingRepo.updateExercise(exercise.id, { archived: true }).catch(() => undefined);
      }
    }
  } finally {
    running = false;
  }
}
