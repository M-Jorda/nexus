import type { ApiResponse } from '@nexus/types';
import { apiClient, unwrap } from './client';

// Mel, 2026-10-06 — the PC's AI on demand from the notes (online).
export const notesAiApi = {
  // Every note still waiting, sorted now.
  sortPending: async (): Promise<number> =>
    unwrap((await apiClient.post<ApiResponse<{ queued: number }>>('/notes/sort-pending')).data).queued,
  // What the AI drew from this note undone, then sorted again.
  resort: async (id: string): Promise<void> => {
    unwrap((await apiClient.post<ApiResponse<{ undone: number; queued: number }>>(`/notes/${id}/resort`)).data);
  },
};
