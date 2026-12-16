import { useQuery } from '@tanstack/react-query';
import * as searchApi from '../api/search.api';
import { searchLocally } from '../offline/notes-repo';
import { canReachPc } from '../offline/can-reach-pc';

// The PC's full-text search when it answers; away from it (or when it fails),
// the phone's own search over its notes and dreams (Story 28.2) — same
// results shape, matched words wrapped the same way.
export function useSearch(query: string, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ['search', query],
    queryFn: async () => {
      if (canReachPc()) {
        try {
          return await searchApi.search(query);
        } catch {
          // The phone's own search below.
        }
      }
      return searchLocally(query);
    },
    enabled: (options?.enabled ?? true) && query.trim().length > 0,
    staleTime: 10_000,
  });
}
