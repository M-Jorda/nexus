import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Dream } from '@nexus/types';
import type { DreamInput } from '../api/dreams.api';
import * as notesRepo from '../offline/notes-repo';
import { useRefreshLocalOnSync } from './useRefreshLocalOnSync';

// Story 26.6: dreams live on the phone (offline/notes-repo.ts).
export function useDreamsList() {
  useRefreshLocalOnSync();
  return useQuery({ queryKey: ['dreams', 'list'], queryFn: () => notesRepo.listDreams() });
}

export function useDream(id: string, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ['dreams', 'detail', id],
    queryFn: async () => {
      const dream = await notesRepo.getDream(id);
      if (!dream) throw new Error('Dream not found');
      return dream;
    },
    enabled: options?.enabled ?? true,
  });
}

// Always resolves to the created Dream (callers attach mentions to it).
export function useCreateDream() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: DreamInput): Promise<Dream> => notesRepo.saveDream(undefined, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['dreams'] }),
  });
}

export function useUpdateDream() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: { id: string } & DreamInput) => notesRepo.saveDream(id, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['dreams'] }),
  });
}

export function useDeleteDream() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => notesRepo.deleteDream(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['dreams'] }),
  });
}
