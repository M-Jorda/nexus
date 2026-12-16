import { useMemo, useRef } from 'react';
import { Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useStartWorkout, useWorkoutsList } from './useTraining';
import { useOccurrencesRange } from './useEvents';
import { isInProgress } from '../lib/training-format';
import { todayDateKey } from '../lib/format';
import { plannedSessions, type PlannedSession } from '../lib/program-week';
import { addDaysKey, mondayOfKey } from '../lib/week';
import { L } from '../i18n';

// The calendar's sessions from `from` to `to` against what was done, and
// starting one in a tap: a copy of the last session of that name, or an
// empty one named after it. A session under way is reopened instead.
export function usePlannedSessions(from?: string, to?: string) {
  const router = useRouter();
  const today = todayDateKey();
  const monday = from ?? mondayOfKey(today);
  const { data: workouts } = useWorkoutsList();
  const { data: occurrences } = useOccurrencesRange(monday, to ?? addDaysKey(monday, 6));
  const startWorkout = useStartWorkout();
  const starting = useRef(false);

  const sessions = useMemo(
    () =>
      plannedSessions(
        workouts ?? [],
        (occurrences ?? [])
          .filter(({ event }) => event.kind === 'workout')
          .map(({ event, date }) => ({ date, title: event.title, startTime: event.startTime })),
        today,
      ),
    [workouts, occurrences, today],
  );

  async function start(session: PlannedSession): Promise<void> {
    const running = (workouts ?? []).find(isInProgress);
    if (running) {
      router.push(`/workouts/${running.id}`);
      return;
    }
    if (starting.current) return;
    starting.current = true;
    try {
      const id = await startWorkout.mutateAsync(
        session.last ? { kind: 'repeat', fromWorkoutId: session.last.id } : { kind: 'empty', name: session.title },
      );
      router.push(`/workouts/${id}`);
    } catch (err) {
      console.error('Start planned workout failed', err);
      Alert.alert(L().sport.bits.cannotStart);
    } finally {
      starting.current = false;
    }
  }

  return { sessions, start };
}
