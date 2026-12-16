import type { ApiResponse } from '@nexus/types';
import { apiClient, unwrap } from './client';

// Epics 21–25 — La Voie. Computed and written on the phone since Stories
// 26.4, 27.2 and 27.3; these two calls are kept for the examen and learning
// writes queued by an older version (lib/query-client.ts resumes them).
export const practice = {
  learning: async (habitId: string, noteId: string): Promise<void> => {
    unwrap((await apiClient.post<ApiResponse<unknown>>('/practice/learning', { habitId, noteId })).data);
  },
  examen: async (noteId: string): Promise<void> => {
    unwrap((await apiClient.post<ApiResponse<{ recorded: true }>>('/practice/examen', { noteId })).data);
  },
};
