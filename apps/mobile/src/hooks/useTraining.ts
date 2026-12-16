import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { ExerciseTrackingType } from '@nexus/types';
import * as trainingRepo from '../offline/training-repo';
import { onSyncStateChange, runSync } from '../offline/sync-executor';
import { autoWorkoutName } from '../lib/training-format';
import { todayDateKey } from '../lib/format';

// Epic 12 training screens read the local mirror only (training-repo.ts) —
// never the API — so they behave the same at the gym offline. Everything is
// under the ['training'] key: local writes invalidate it, and so does every
// finished sync run, since the pull half (training-hydration.ts) may have
// brought changes made on the web.
export const TRAINING_KEY = ['training'] as const;

// One sync listener for the whole app, however many training hooks are
// mounted (one per hook instance meant N invalidations per sync, each
// cancelling the previous refetch). Refreshes after *every* finished run —
// 'error' included: the pull half (training-hydration.ts) still ran even if
// one pushed operation failed.
let subscribedClient: QueryClient | null = null;

function useRefreshOnSync(): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (subscribedClient === queryClient) {
      return;
    }
    subscribedClient = queryClient;
    onSyncStateChange((state) => {
      if (state !== 'syncing') {
        void queryClient.invalidateQueries({ queryKey: TRAINING_KEY }, { cancelRefetch: false });
      }
    });
  }, [queryClient]);
}

export function useWorkoutsList() {
  useRefreshOnSync();
  return useQuery({
    queryKey: [...TRAINING_KEY, 'workouts'],
    queryFn: () => trainingRepo.listWorkouts(),
  });
}

export function useWorkoutTree(workoutId: string) {
  useRefreshOnSync();
  return useQuery({
    queryKey: [...TRAINING_KEY, 'workout', workoutId],
    queryFn: () => trainingRepo.getWorkoutTree(workoutId),
    enabled: workoutId.length > 0,
  });
}

export type StartWorkoutInput = { kind: 'empty'; name?: string } | { kind: 'repeat'; fromWorkoutId: string };

// Resolves to the new session's id.
export function useStartWorkout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: StartWorkoutInput): Promise<string> => {
      const date = todayDateKey();
      return input.kind === 'empty'
        ? trainingRepo.createWorkout({ name: input.name ?? autoWorkoutName(date), date })
        : trainingRepo.repeatWorkout(input.fromWorkoutId, date);
    },
    // Not awaited: navigating to the new session shouldn't wait for the list
    // to refetch behind it.
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: TRAINING_KEY });
    },
  });
}

// Pull-to-refresh: push local changes and pull the server's (no-op offline),
// then re-read the local mirror.
export async function refreshTraining(queryClient: ReturnType<typeof useQueryClient>): Promise<void> {
  await runSync();
  await queryClient.invalidateQueries({ queryKey: TRAINING_KEY });
}

// Ends a session right away (from the start sheet, when an unfinished one is
// in the way of starting a new one).
export function useFinishWorkout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (workoutId: string) => trainingRepo.finishWorkout(workoutId, {}),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: TRAINING_KEY });
    },
  });
}

// Story 15.6: create or edit a catalog exercise (Sport → Progression).
export function useSaveExercise() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      id?: string;
      name: string;
      trackingType: ExerciseTrackingType;
      restSeconds: number | null;
      archived?: boolean;
    }) => {
      if (input.id) {
        await trainingRepo.updateExercise(input.id, input);
        return input.id;
      }
      return trainingRepo.createExercise(input);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: TRAINING_KEY });
    },
  });
}
