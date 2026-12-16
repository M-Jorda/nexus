import type { ApiResponse, Exercise, WorkoutLog } from '@nexus/types';
import { apiClient, unwrap } from './client';

// Read-only: the mobile app writes training data exclusively through
// POST /sync (offline-first, Story 12.3); these feed the local mirror.
export async function listExercises(): Promise<Exercise[]> {
  const res = await apiClient.get<ApiResponse<Exercise[]>>('/exercises', {
    params: { includeArchived: 'true' },
  });
  return unwrap(res.data);
}

export async function listWorkouts(): Promise<WorkoutLog[]> {
  const res = await apiClient.get<ApiResponse<WorkoutLog[]>>('/workouts');
  return unwrap(res.data);
}
