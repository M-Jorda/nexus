import {
  excludedFromProgress,
  movementChangedOn,
  recordOf,
  repsAtWeightBest,
  stagnationOf,
  totalBest,
  type Exercise,
  type ProgressMark,
  type WorkoutLog,
  type WorkoutSet,
} from '@nexus/types';
import * as trainingRepo from '../offline/training-repo';
import { METRIC_LABELS, buildProgress, formatMetricValue, metricFor } from './progression';
import { L } from '../i18n';
import { loadText } from './units';

// Mel, 2026-10-17 — the coach's points 3 and 4: an exercise's records and
// long stalls, computed from its sessions (the best set of each, as the
// progression screen), never guessed by the AI.

type Session = { workoutId: string; date: string; createdAt: string; sets: WorkoutSet[] };

export function progressMarks(
  exercise: Pick<Exercise, 'trackingType'>,
  sessions: Session[],
  variant: string | null = null,
): ProgressMark[] {
  return buildProgress(exercise.trackingType, sessions, variant).map(({ workoutId, date, value }) => ({
    workoutId,
    date,
    value,
  }));
}

const lowerIsBetter = (exercise: Pick<Exercise, 'trackingType'>) => exercise.trackingType === 'DISTANCE';

function comparable(exercise: Pick<Exercise, 'coachNotes'>, sessions: Session[]): Session[] {
  const since = movementChangedOn(exercise);
  return since ? sessions.filter((session) => session.date >= since) : sessions;
}

// Mel, 2026-10-23 — a set's variant (« Tempo 3-2-1 », « 1½ »): sets compare
// only within the same one. The variants of these done sets, normal first.
const variantOf = (set: WorkoutSet) => set.variant ?? null;
const done = (sets: WorkoutSet[]) => sets.filter((set) => set.completedAt !== null);
function variantsIn(sets: WorkoutSet[]): Array<string | null> {
  return [...new Set(done(sets).map(variantOf))].sort((a, b) => Number(a !== null) - Number(b !== null));
}
const named = (variant: string | null) => (variant ? L().sport.insights.in(variant) : '');

export interface ExerciseRecord {
  exerciseId: string;
  name: string;
  // « 1RM estimé 82,5 kg (avant 80 kg) ».
  text: string;
  // Mel, 2026-10-21: a record, or a victory — better than every session
  // before without being a record (more reps at a weight, more in all).
  kind?: 'record' | 'victory';
}

export function recordIn(exercise: Exercise, sessions: Session[], workoutId: string): ExerciseRecord | null {
  const target = sessions.find((session) => session.workoutId === workoutId);
  if (!target) return null;
  const metric = metricFor(exercise.trackingType);
  for (const variant of variantsIn(target.sets)) {
    const marks = progressMarks(exercise, comparable(exercise, sessions), variant);
    const record = recordOf(marks, workoutId, lowerIsBetter(exercise));
    if (!record) continue;
    return {
      exerciseId: exercise.id,
      name: exercise.name,
      text: L().sport.insights.record(
        `${METRIC_LABELS[metric]} ${formatMetricValue(metric, record.value)}`,
        named(variant),
        formatMetricValue(metric, record.previous),
      ),
    };
  }
  return null;
}

// What this session did better than every one before, when it holds no record.
export function victoryIn(exercise: Exercise, sessions: Session[], workoutId: string): ExerciseRecord | null {
  const target = sessions.find((session) => session.workoutId === workoutId);
  if (!target) return null;
  const before = comparable(exercise, sessions).filter(
    (session) =>
      session.workoutId !== workoutId &&
      (session.date < target.date || (session.date === target.date && session.createdAt < target.createdAt)),
  );
  const victory = (text: string): ExerciseRecord => ({
    exerciseId: exercise.id,
    name: exercise.name,
    text,
    kind: 'victory',
  });
  for (const variant of variantsIn(target.sets)) {
    const only = (sets: WorkoutSet[]) => done(sets).filter((set) => variantOf(set) === variant);
    const earlier = before.map((session) => only(session.sets));
    const now = only(target.sets);
    const tag = named(variant);
    if (exercise.trackingType === 'WEIGHT_REPS') {
      const best = repsAtWeightBest(now, earlier);
      if (best) {
        return victory(L().sport.insights.repsAtWeight(loadText(best.weightKg), tag, best.reps, String(best.previous)));
      }
    } else if (exercise.trackingType === 'BODYWEIGHT_REPS') {
      const best = totalBest('reps', now, earlier);
      if (best) return victory(L().sport.insights.totalReps(best.total, tag, String(best.previous)));
    } else if (exercise.trackingType === 'DURATION') {
      const best = totalBest('duration', now, earlier);
      const clock = (seconds: number) => formatMetricValue('MAX_DURATION_SEC', seconds);
      if (best) return victory(L().sport.insights.totalTime(clock(best.total), tag, clock(best.previous)));
    }
  }
  return null;
}

// The stall in words for the coach's prompt, or null — judged in the variant
// the latest session did most.
export function stallIn(exercise: Exercise, sessions: Session[]): string | null {
  const latest = [...sessions].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
  )[0];
  const counts = new Map<string | null, number>();
  for (const set of done(latest?.sets ?? [])) counts.set(variantOf(set), (counts.get(variantOf(set)) ?? 0) + 1);
  const variant =
    [...counts.entries()].sort((a, b) => b[1] - a[1] || Number(a[0] !== null) - Number(b[0] !== null))[0]?.[0] ?? null;
  const stall = stagnationOf(progressMarks(exercise, comparable(exercise, sessions), variant), lowerIsBetter(exercise));
  if (!stall) return null;
  const metric = metricFor(exercise.trackingType);
  // For the coach's prompt: in French, as the prompt.
  const inVariant = variant ? ` en ${variant}` : '';
  return `STAGNATION${inVariant} : meilleur ${METRIC_LABELS[metric].toLowerCase()} ${formatMetricValue(metric, stall.best)} le ${stall.since}, pas dépassé depuis ${stall.sessions} séances (${stall.days} jours).`;
}

// The records of a finished session (its exercises' own history), then its
// victories; records first.
export async function sessionRecords(workout: WorkoutLog): Promise<ExerciseRecord[]> {
  const records: ExerciseRecord[] = [];
  for (const entry of workout.exercises) {
    if (excludedFromProgress(entry.section) || !entry.sets.some((set) => set.completedAt !== null)) continue;
    const { sessions } = await trainingRepo.exerciseHistory(entry.exercise.id);
    const found = recordIn(entry.exercise, sessions, workout.id) ?? victoryIn(entry.exercise, sessions, workout.id);
    if (found && !records.some((other) => other.exerciseId === found.exerciseId)) records.push(found);
  }
  return records.sort((a, b) => Number(a.kind === 'victory') - Number(b.kind === 'victory'));
}
