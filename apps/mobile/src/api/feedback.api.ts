import { apiClient, unwrap } from './client';
import type { ApiResponse } from '@nexus/types';

// Mel, 2026-11-05 — the « Bug et retour » tickets kept on the server, read
// by the owner's account (apps/api/src/routes/feedback).
export interface FeedbackTicket {
  id: string;
  kind: 'bug' | 'idea' | 'other';
  message: string;
  info: string | null;
  createdAt: string;
  readAt: string | null;
  email: string | null;
  firstName: string | null;
}

export async function listFeedback(): Promise<FeedbackTicket[]> {
  const res = await apiClient.get<ApiResponse<FeedbackTicket[]>>('/feedback');
  return unwrap(res.data);
}

export async function markFeedbackRead(): Promise<void> {
  await apiClient.post('/feedback/read', {});
}
