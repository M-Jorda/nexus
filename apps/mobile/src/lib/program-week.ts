import type { WorkoutLog } from '@nexus/types';
import { isInProgress } from './training-format';

// Mel, 2026-11-02 — « je ne vois pas ce que cet onglet me sert »: the week's
// planned sessions one by one, each tied to what was done and to the last
// session of the same name (what « Démarrer » copies). Pure.

export type PlannedStatus = 'done' | 'today' | 'missed' | 'upcoming';

export interface PlannedSession {
  key: string;
  date: string;
  title: string;
  status: PlannedStatus;
  // The session that did it.
  doneId: string | null;
  // The latest finished session of that name, to start from.
  last: WorkoutLog | null;
}

const nameKey = (name: string) => name.trim().toLocaleLowerCase('fr-FR');

// « Haut du corp » in the calendar is « Haut du corps » in the sessions.
function sameRoutine(a: string, b: string): boolean {
  const [x, y] = [nameKey(a), nameKey(b)];
  return (
    x !== '' && y !== '' && (x === y || (Math.min(x.length, y.length) >= 3 && (x.startsWith(y) || y.startsWith(x))))
  );
}

const isDone = (workout: WorkoutLog) =>
  !isInProgress(workout) && workout.exercises.some((entry) => entry.sets.some((set) => set.completedAt !== null));

export function plannedSessions(
  workouts: readonly WorkoutLog[],
  occurrences: ReadonlyArray<{ date: string; title: string; startTime?: string | null }>,
  today: string,
): PlannedSession[] {
  const done = workouts.filter(isDone);
  const newestFirst = [...done].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const sorted = [...occurrences].sort(
    (a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? ''),
  );
  const used = new Set<string>();
  const doneIds = new Map<number, string>();
  // By name first; then what is left that day (a session renamed on the spot).
  sorted.forEach((session, index) => {
    const match = done.find(
      (workout) => workout.date === session.date && !used.has(workout.id) && sameRoutine(workout.name, session.title),
    );
    if (match) {
      used.add(match.id);
      doneIds.set(index, match.id);
    }
  });
  sorted.forEach((session, index) => {
    if (doneIds.has(index)) return;
    const match = done.find((workout) => workout.date === session.date && !used.has(workout.id));
    if (match) {
      used.add(match.id);
      doneIds.set(index, match.id);
    }
  });
  return sorted.map((session, index) => {
    const doneId = doneIds.get(index) ?? null;
    return {
      key: `${session.date}:${session.title}:${index}`,
      date: session.date,
      title: session.title,
      doneId,
      status: doneId ? 'done' : session.date === today ? 'today' : session.date < today ? 'missed' : 'upcoming',
      last: newestFirst.find((workout) => sameRoutine(workout.name, session.title)) ?? null,
    };
  });
}
