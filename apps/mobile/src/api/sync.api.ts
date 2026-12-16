import type { ApiResponse, SyncOperation, SyncResponse, SyncSnapshot, SyncSnapshotTable } from '@nexus/types';
import { apiClient, unwrap } from './client';

// `timeout`: a batch carrying a voice note's audio needs far more than the
// client's 15 s default to go up over Tailscale.
export async function sync(operations: SyncOperation[], timeout?: number): Promise<SyncResponse> {
  const res = await apiClient.post<ApiResponse<SyncResponse>>('/sync', { operations }, timeout ? { timeout } : {});
  return unwrap(res.data);
}

// Epic 26: the local-first tables as the server has them (local-sync.ts).
export async function snapshot(tables: SyncSnapshotTable[]): Promise<SyncSnapshot> {
  const res = await apiClient.get<ApiResponse<SyncSnapshot>>('/sync/snapshot', {
    params: { tables: tables.join(',') },
  });
  return unwrap(res.data);
}
