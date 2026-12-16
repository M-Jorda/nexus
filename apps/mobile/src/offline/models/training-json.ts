import {
  MUSCLE_IDS,
  normalizeExerciseSettings,
  type ExerciseCoach,
  type ExerciseCoachNote,
  type ExerciseMuscles,
  type ExerciseSettings,
  type MuscleId,
  type WorkoutCoachReview,
} from '@nexus/types';

// Mel, 2026-10-06 — what the JSON columns of the training tables may hold:
// anything else (an unknown muscle, a malformed value) is dropped on read.

const KNOWN = new Set<string>(MUSCLE_IDS);

export function sanitizeMuscleList(raw: unknown): MuscleId[] {
  return Array.isArray(raw) ? [...new Set(raw.filter((id): id is MuscleId => KNOWN.has(id as string)))] : [];
}

export function sanitizeMuscles(raw: unknown): ExerciseMuscles | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Partial<ExerciseMuscles>;
  return {
    primary: sanitizeMuscleList(value.primary),
    secondary: sanitizeMuscleList(value.secondary),
    by: value.by === 'mel' ? 'mel' : 'ai',
    ...(typeof value.catalogId === 'string' || value.catalogId === null ? { catalogId: value.catalogId } : {}),
    ...(typeof value.rev === 'number' ? { rev: value.rev } : {}),
  };
}

export function sanitizeCoach(raw: unknown): ExerciseCoach | null {
  const value = raw as Partial<ExerciseCoach> | null;
  return value && typeof value === 'object' && typeof value.text === 'string' && typeof value.at === 'string'
    ? (value as ExerciseCoach)
    : null;
}

export function sanitizeCoachNotes(raw: unknown): ExerciseCoachNote[] | null {
  if (!Array.isArray(raw)) return null;
  return raw.flatMap((note: Partial<ExerciseCoachNote> | null) =>
    note && typeof note.text === 'string' && typeof note.at === 'string'
      ? [
          {
            at: note.at,
            text: note.text,
            ...(typeof note.movementChangedOn === 'string' && { movementChangedOn: note.movementChangedOn }),
          },
        ]
      : [],
  );
}

export function sanitizeCoachReview(raw: unknown): WorkoutCoachReview | null {
  const value = raw as Partial<WorkoutCoachReview> | null;
  if (!value || typeof value !== 'object' || typeof value.summary !== 'string' || typeof value.at !== 'string') {
    return null;
  }
  return {
    summary: value.summary,
    under: sanitizeMuscleList(value.under),
    over: sanitizeMuscleList(value.over),
    at: value.at,
    ...(value.lighterWeek === true && { lighterWeek: true }),
  };
}

// Story 32.1.
export const sanitizeExerciseSettings = (raw: unknown): ExerciseSettings | null => normalizeExerciseSettings(raw);
