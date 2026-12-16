import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { exerciseChanges, previousSessionOf, type WorkoutLog } from '@nexus/types';
import { TRAINING_KEY } from '../../../hooks/useTraining';
import { localSessionKcal } from '../../../offline/energy-repo';
import * as trainingRepo from '../../../offline/training-repo';
import { bestSet } from './recap-format';

const NO_CHANGES: ReadonlyMap<string, number> = new Map();

// Story 30.5: the session compared with (the last one of the same name) and
// each exercise's change against it — read from the phone, offline.
export function useSessionRecap(workout: WorkoutLog) {
  const { data } = useQuery({
    queryKey: [...TRAINING_KEY, 'recap', workout.id, workout.name, workout.date, workout.updatedAt],
    // Plain data only: the query cache is written to disk as JSON.
    queryFn: async () => {
      const previous = previousSessionOf(await trainingRepo.workoutsNamed(workout.name), workout);
      return previous ? { previous, kcal: await localSessionKcal(previous.id) } : null;
    },
  });
  const previous = data?.previous ?? null;
  const changes = useMemo(
    () => (previous ? exerciseChanges(workout, previous, bestSet) : NO_CHANGES),
    [workout, previous],
  );
  return { previous, previousKcal: data?.kcal ?? null, changes };
}
