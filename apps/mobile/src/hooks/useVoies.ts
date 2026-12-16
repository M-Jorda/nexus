import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Practice, PruneAction } from '@nexus/types';
import { useLogHabit } from './useHabits';
import { useInvalidateMemoire } from './useMemoire';
import * as voiesRepo from '../offline/voies-repo';
import { livedDayKey } from '../lib/format';
import { useRefreshLocalOnSync } from './useRefreshLocalOnSync';

// Epics 21–25 — La Voie (Terre, Eau, Feu, Vent, Vide): online-first like
// Mémoire, under the same ['memoire'] query keys so its invalidations reach
// them.

// Epic 21 — La Voie, la Terre: today's socles, principle and examen.
// Story 27.2: computed on the phone (offline/voies-repo.ts::localPractice).
export function usePractice() {
  useRefreshLocalOnSync();
  return useQuery({ queryKey: ['memoire', 'practice'], queryFn: () => voiesRepo.localPractice() });
}

// A socle is a habit: checked through the habit log (works offline), the
// card patched at once and re-read from the PC afterwards.
export function useToggleSocle() {
  const queryClient = useQueryClient();
  const logHabit = useLogHabit();
  return useMutation({
    mutationFn: ({ habitId, done }: { habitId: string; done: boolean }) =>
      logHabit.mutateAsync({ id: habitId, completed: done, date: livedDayKey() }),
    onMutate: async ({ habitId, done }) => {
      await queryClient.cancelQueries({ queryKey: ['memoire', 'practice'] });
      const previous = queryClient.getQueryData<Practice>(['memoire', 'practice']);
      if (previous) {
        queryClient.setQueryData<Practice>(['memoire', 'practice'], {
          ...previous,
          socles: previous.socles.map((socle) =>
            socle.habitId === habitId && socle.done !== done
              ? { ...socle, done, streak: Math.max(0, socle.streak + (done ? 1 : -1)) }
              : socle,
          ),
        });
      }
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(['memoire', 'practice'], context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['memoire', 'practice'] }),
  });
}

// Mel, 2026-09-27: socles added, moved between required and secondary, removed.
// Story 26.4: written on the phone (habits); the Terre card, still read
// from the PC, catches up after the next sync.
export function useAddSocle() {
  const invalidate = useInvalidateMemoire();
  return useMutation({
    mutationFn: (input: { name: string; required: boolean; timesPerWeek?: number | null }) => voiesRepo.addSocle(input),
    onSuccess: invalidate,
  });
}

export function useUpdateSocle() {
  const invalidate = useInvalidateMemoire();
  return useMutation({
    mutationFn: ({
      habitId,
      input,
    }: {
      habitId: string;
      input: { name?: string; required?: boolean; timesPerWeek?: number | null };
    }) => voiesRepo.updateSocle(habitId, input),
    onSuccess: invalidate,
  });
}

export function useRemoveSocle() {
  const invalidate = useInvalidateMemoire();
  return useMutation({ mutationFn: (habitId: string) => voiesRepo.removeSocle(habitId), onSuccess: invalidate });
}

// Epic 23 — La Voie, le Feu: the battle under way (its steps are tasks,
// saved with useSaveTask, which refreshes it).
// Story 26.4: the battle lives on the phone, its figures computed there.
export function useActiveBattle() {
  useRefreshLocalOnSync();
  return useQuery({ queryKey: ['memoire', 'battle', 'active'], queryFn: () => voiesRepo.getActiveBattle() });
}

// Mel, 2026-10-10 — Cap: each socle's last four weeks.
export function useSocleRegularity() {
  useRefreshLocalOnSync();
  return useQuery({ queryKey: ['memoire', 'regularity'], queryFn: () => voiesRepo.socleRegularity() });
}

// Mel, 2026-10-10 — Cap, « Mes projets »: several under way at once.
export function useActiveBattles() {
  useRefreshLocalOnSync();
  return useQuery({ queryKey: ['memoire', 'battles', 'active'], queryFn: () => voiesRepo.listActiveBattles() });
}

export function useBattle(id: string | undefined) {
  useRefreshLocalOnSync();
  return useQuery({
    queryKey: ['memoire', 'battle', 'one', id],
    queryFn: () => voiesRepo.getBattle(id!),
    enabled: !!id,
  });
}

export function useCreateBattle() {
  const invalidate = useInvalidateMemoire();
  return useMutation({
    mutationFn: (input: {
      title: string;
      deadline: string;
      steps?: string[];
      why?: string | null;
      reward?: string | null;
    }) => voiesRepo.createBattle(input),
    onSuccess: invalidate,
  });
}

export function useUpdateBattle() {
  const invalidate = useInvalidateMemoire();
  return useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: { title?: string; deadline?: string; why?: string | null; reward?: string | null };
    }) => voiesRepo.updateBattle(id, input),
    onSuccess: invalidate,
  });
}

// A project's steps dragged into a new order.
export function useReorderSteps() {
  const invalidate = useInvalidateMemoire();
  return useMutation({ mutationFn: (ids: string[]) => voiesRepo.reorderSteps(ids), onSuccess: invalidate });
}

export function useFinishBattle() {
  const invalidate = useInvalidateMemoire();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'won' | 'abandoned' }) => voiesRepo.finishBattle(id, status),
    onSuccess: invalidate,
  });
}

// Epic 24 — La Voie, le Vent.
// Story 27.3: computed on the phone (offline/voies-repo.ts::localVent).
export function useVent() {
  useRefreshLocalOnSync();
  return useQuery({ queryKey: ['memoire', 'vent'], queryFn: () => voiesRepo.localVent() });
}

// Epic 25 — La Voie, le Vide: the monthly retreat and what to let go.
// Story 27.3: the retreat as last pulled (PC-made), the let-go list computed
// here, its actions written here.
export function useVoid() {
  useRefreshLocalOnSync();
  return useQuery({ queryKey: ['memoire', 'void'], queryFn: () => voiesRepo.localVoid() });
}

export function usePrune() {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateMemoire();
  return useMutation({
    mutationFn: (input: { type: 'socle' | 'task'; id: string; action: PruneAction }) => voiesRepo.pruneLocally(input),
    onSuccess: () => Promise.all([invalidate(), queryClient.invalidateQueries({ queryKey: ['habits'] })]),
  });
}

// The evening examen and a socle's learning, after a dictation: written on
// the phone and sent after the note (Story 26.4), the examen shown done at once.
export function useRecordExamen() {
  const queryClient = useQueryClient();
  return useMutation<void, Error, string>({
    mutationFn: (noteId) => voiesRepo.recordExamen(noteId),
    onMutate: () => {
      queryClient.setQueryData<Practice>(['memoire', 'practice'], (practice) =>
        practice ? { ...practice, examenDone: true } : practice,
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['memoire', 'practice'] }),
  });
}

export function useRecordLearning() {
  const invalidate = useInvalidateMemoire();
  return useMutation<void, Error, { habitId: string; noteId: string }>({
    mutationFn: ({ habitId, noteId }) => voiesRepo.recordLearning(habitId, noteId),
    onSettled: invalidate,
  });
}
