import type { ApiResponse, GraphNodesResponse } from '@nexus/types';
import { apiClient, unwrap } from './client';

export async function getNodes(): Promise<GraphNodesResponse> {
  const res = await apiClient.get<ApiResponse<GraphNodesResponse>>('/graph/nodes');
  return unwrap(res.data);
}
