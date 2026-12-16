import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateHabitRequest, Habit } from '@nexus/types';
import * as habitsRepo from '../offline/habits-repo';
import { useRefreshLocalOnSync } from './useRefreshLocalOnSync';

// Epic 26 (Story 26.1): habits live on the phone (offline/habits-repo.ts) —
// every read and write works without the PC; local-sync.ts sends the changes
// and brings the server's back, after which these queries are re-read.

export function useHabitsList() {
  useRefreshLocalOnSync();
  return useQuery({ queryKey: ['habits', 'list'], queryFn: () => habitsRepo.listHabits() });
}

export function useHabit(id: string) {
  useRefreshLocalOnSync();
  return useQuery({
    queryKey: ['habits', 'detail', id],
    queryFn: async () => {
      const habit = await habitsRepo.getHabit(id);
      if (!habit) throw new Error('Habit not found');
      return habit;
    },
  });
}

export function useHabitLogs(id: string) {
  return useQuery({ queryKey: ['habits', 'logs', id], queryFn: () => habitsRepo.habitLogs(id) });
}

export function useCreateHabit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateHabitRequest) => habitsRepo.createHabit(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['habits'] }),
  });
}

export function useUpdateHabit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: { id: string } & habitsRepo.UpdateHabitInput) => habitsRepo.updateHabit(id, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['habits'] }),
  });
}

// AC (Story 5.4): the circle fills and the streak moves at once — the
// optimistic patch, then the local tables are re-read.
export function useLogHabit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, completed, date }: { id: string; completed: boolean; date?: string }) =>
      habitsRepo.logHabit(id, completed, date),
    onMutate: async ({ id, completed }) => {
      await queryClient.cancelQueries({ queryKey: ['habits', 'list'] });
      await queryClient.cancelQueries({ queryKey: ['habits', 'detail', id] });
      const previousList = queryClient.getQueryData<Habit[]>(['habits', 'list']);
      const previousDetail = queryClient.getQueryData<Habit>(['habits', 'detail', id]);
      const patch = (habit: Habit): Habit =>
        habit.id !== id || habit.completedToday === completed
          ? habit
          : { ...habit, completedToday: completed, streak: Math.max(0, habit.streak + (completed ? 1 : -1)) };
      if (previousList) queryClient.setQueryData<Habit[]>(['habits', 'list'], previousList.map(patch));
      if (previousDetail) queryClient.setQueryData<Habit>(['habits', 'detail', id], patch(previousDetail));
      return { previousList, previousDetail };
    },
    onError: (_err, { id }, context) => {
      if (context?.previousList) queryClient.setQueryData(['habits', 'list'], context.previousList);
      if (context?.previousDetail) queryClient.setQueryData(['habits', 'detail', id], context.previousDetail);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['habits'] }),
  });
}
