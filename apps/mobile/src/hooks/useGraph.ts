import { useQuery } from '@tanstack/react-query';
import * as graphApi from '../api/graph.api';

// `enabled` is gated on the caller's connectivity check (pcBaseUrl) — same
// shape as useNutritionLog: without it, a disconnected
// phone would still fire (and fail) a request before the offline state
// takes over (Story 9.6 AC3: "no partial load").
export function useGraphNodes(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ['graph', 'nodes'],
    queryFn: graphApi.getNodes,
    staleTime: 30_000,
    enabled: options?.enabled ?? true,
  });
}
