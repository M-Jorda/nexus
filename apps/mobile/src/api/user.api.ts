import type { ApiResponse, UpdateNutritionTargetsRequest, UpdatePersonalInfoRequest, UserProfile } from '@nexus/types';
import { apiClient, unwrap } from './client';

export async function getMe(): Promise<UserProfile> {
  const res = await apiClient.get<ApiResponse<UserProfile>>('/users/me');
  return unwrap(res.data);
}

export async function updatePersonalInfo(input: UpdatePersonalInfoRequest): Promise<UserProfile> {
  const res = await apiClient.put<ApiResponse<UserProfile>>('/users/me/personal-info', input);
  return unwrap(res.data);
}

// Daily targets (kcal, protein, carbs, fat) — the Nutrition summary.
export async function updateNutritionTargets(input: UpdateNutritionTargetsRequest): Promise<UserProfile> {
  const res = await apiClient.put<ApiResponse<UserProfile>>('/users/me/nutrition-targets', input);
  return unwrap(res.data);
}

// Mel, 2026-11-04 — « Supprimer mon compte » (RGPD): the account and all it
// holds, on the server; the password asked again.
export async function deleteMe(password: string): Promise<void> {
  await apiClient.delete('/users/me', { data: { password }, timeout: 30_000 });
}
