import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ChatQuery } from '@nexus/types';
import * as chatApi from '../api/chat.api';

export function useChatHistory(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ['chat', 'list'],
    queryFn: chatApi.list,
    staleTime: 10_000,
    enabled: options?.enabled ?? true,
  });
}

// Poll-while-pending — a ChatQuery starts "pending" and
// apps/api/src/workers/chat-worker.ts fills in the answer asynchronously
// (ARCH-9: Ollama is never called from a route handler), so the client
// polls rather than getting the answer inline (same shape as the
// voice-transcription poll).
export function useChatQuery(id: string, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ['chat', 'detail', id],
    queryFn: () => chatApi.get(id),
    enabled: (options?.enabled ?? true) && id.length > 0,
    refetchInterval: (query) => ((query.state.data as ChatQuery | undefined)?.status === 'pending' ? 1500 : false),
  });
}

export function useCreateChatQuery() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (question: string) => chatApi.create(question),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['chat', 'list'] });
    },
  });
}
