import type { ApiResponse, GenreColor, NoteGenre } from '@nexus/types';
import { apiClient, unwrap } from './client';

// Mel, 2026-10-05 — Esprit's genres, edited by Mel on the PC (online); the
// notes' own choices travel with them through sync.
export const noteGenresApi = {
  accept: async (id: string): Promise<NoteGenre> =>
    unwrap((await apiClient.post<ApiResponse<NoteGenre>>(`/notes/genres/${id}/accept`)).data),
  update: async (id: string, patch: { name?: string; color?: GenreColor; description?: string }): Promise<NoteGenre> =>
    unwrap((await apiClient.patch<ApiResponse<NoteGenre>>(`/notes/genres/${id}`, patch)).data),
  merge: async (id: string, intoId: string): Promise<void> => {
    unwrap((await apiClient.post<ApiResponse<{ merged: true }>>(`/notes/genres/${id}/merge`, { intoId })).data);
  },
  remove: async (id: string): Promise<void> => {
    unwrap((await apiClient.delete<ApiResponse<{ deleted: true }>>(`/notes/genres/${id}`)).data);
  },
  reread: async (): Promise<number> => {
    return unwrap((await apiClient.post<ApiResponse<{ queued: number }>>('/notes/genres/reread')).data).queued;
  },
  classify: async (): Promise<void> => {
    unwrap((await apiClient.post<ApiResponse<{ queued: true }>>('/notes/genres/classify')).data);
  },
};
