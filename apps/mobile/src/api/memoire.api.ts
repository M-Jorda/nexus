import type {
  Coach,
  Digest,
  EventKind,
  Review,
  Revision,
  RevisionEvent,
  AiAction,
  ApiResponse,
  Card,
  SaveTaskRequest,
  Task,
} from '@nexus/types';
import { apiClient, unwrap } from './client';

// Epic 17 — Mémoire lives on the PC (the AI files Items there); online-first.

// Kept for the task writes queued by an older version (lib/query-client.ts
// resumes them after the update); the app reads and writes tasks locally.
export const tasks = {
  list: async (status: 'open' | 'done'): Promise<Task[]> =>
    unwrap((await apiClient.get<ApiResponse<Task[]>>('/tasks', { params: { status } })).data),
  create: async (input: SaveTaskRequest): Promise<Task> =>
    unwrap((await apiClient.post<ApiResponse<Task>>('/tasks', input)).data),
  update: async (id: string, input: SaveTaskRequest): Promise<Task> =>
    unwrap((await apiClient.put<ApiResponse<Task>>(`/tasks/${id}`, input)).data),
  remove: async (id: string): Promise<void> => {
    unwrap((await apiClient.delete<ApiResponse<{ deleted: true }>>(`/tasks/${id}`)).data);
  },
};

export const aiActions = {
  list: async (): Promise<AiAction[]> => unwrap((await apiClient.get<ApiResponse<AiAction[]>>('/ai-actions')).data),
  undo: async (id: string): Promise<AiAction> =>
    unwrap((await apiClient.post<ApiResponse<AiAction>>(`/ai-actions/${id}/undo`)).data),
};

// Epic 18 (FR-39) — what comes back before an interview / a correction, and
// the Accueil "à revoir" tile.
export const revision = {
  upcoming: async (): Promise<RevisionEvent[]> =>
    unwrap((await apiClient.get<ApiResponse<RevisionEvent[]>>('/revision/upcoming')).data),
  get: async (eventId: string): Promise<Revision> =>
    unwrap((await apiClient.get<ApiResponse<Revision>>(`/revision/${eventId}`)).data),
  setKind: async (eventId: string, kind: EventKind | null): Promise<void> => {
    unwrap((await apiClient.put<ApiResponse<unknown>>(`/revision/${eventId}/kind`, { kind })).data);
  },
};

export const review = {
  get: async (): Promise<Review> => unwrap((await apiClient.get<ApiResponse<Review>>('/review')).data),
  markReviewed: async (cardId: string): Promise<Card> =>
    unwrap((await apiClient.post<ApiResponse<Card>>(`/cards/${cardId}/reviewed`)).data),
};

// Epic 19 (FR-43) — the morning dev digest.
export const digest = {
  today: async (): Promise<Digest | null> =>
    (await apiClient.get<ApiResponse<Digest | null>>('/digest/today')).data.data,
  keep: async (id: string, index: number): Promise<Digest> =>
    unwrap((await apiClient.post<ApiResponse<Digest>>(`/digest/${id}/keep`, { index })).data),
};

// Epic 20 — the coach.
export const coach = {
  get: async (): Promise<Coach> => unwrap((await apiClient.get<ApiResponse<Coach>>('/coach')).data),
  dismiss: async (alertId: string): Promise<void> => {
    unwrap((await apiClient.post<ApiResponse<{ dismissed: true }>>(`/coach/alerts/${alertId}/dismiss`)).data);
  },
  // Mel, 2026-10-12: the trends the phone raised away from the PC, on its return.
  sendPhoneAlerts: async (
    alerts: Array<{ id: string; kind: string; day: string; title: string; body: string; dismissed: boolean }>,
  ): Promise<void> => {
    unwrap((await apiClient.post<ApiResponse<{ kept: number }>>('/coach/alerts/phone', { alerts })).data);
  },
};
