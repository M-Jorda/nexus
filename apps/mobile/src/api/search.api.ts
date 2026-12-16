import type { ApiResponse, SearchResult } from '@nexus/types';
import { apiClient, unwrap } from './client';

export async function search(query: string): Promise<SearchResult[]> {
  const res = await apiClient.get<ApiResponse<SearchResult[]>>('/search', { params: { q: query } });
  return unwrap(res.data);
}
