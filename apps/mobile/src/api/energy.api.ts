import type { ApiResponse, DailyActivityRow, WeightReview } from '@nexus/types';
import { apiClient, unwrap } from './client';

// What NEXUS stored from the watch (the "Données santé" screen).
export async function listActivity(days = 30): Promise<DailyActivityRow[]> {
  const res = await apiClient.get<ApiResponse<DailyActivityRow[]>>('/activity/daily', { params: { days } });
  return unwrap(res.data);
}

// Mel, 2026-10-04 — the Sunday review: made once per week on the PC (the
// phone's date says which), then returned as kept.
export async function runWeightReview(today: string): Promise<WeightReview> {
  const res = await apiClient.post<ApiResponse<WeightReview>>('/energy/weight-review', { today });
  return unwrap(res.data);
}

export async function listWeightReviews(): Promise<WeightReview[]> {
  const res = await apiClient.get<ApiResponse<WeightReview[]>>('/energy/weight-review');
  return unwrap(res.data);
}

export async function decideWeightReview(id: string, decision: 'applied' | 'dismissed'): Promise<WeightReview> {
  const res = await apiClient.post<ApiResponse<WeightReview>>(`/energy/weight-review/${id}/decision`, { decision });
  return unwrap(res.data);
}
