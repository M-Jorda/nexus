import type { ApiResponse, ChatQuery } from '@nexus/types';
import { apiClient, unwrap } from './client';

export async function create(question: string): Promise<ChatQuery> {
  const res = await apiClient.post<ApiResponse<ChatQuery>>('/chat', { question });
  return unwrap(res.data);
}

export async function get(id: string): Promise<ChatQuery> {
  const res = await apiClient.get<ApiResponse<ChatQuery>>(`/chat/${id}`);
  return unwrap(res.data);
}

export async function list(): Promise<ChatQuery[]> {
  const res = await apiClient.get<ApiResponse<ChatQuery[]>>('/chat');
  return unwrap(res.data);
}
