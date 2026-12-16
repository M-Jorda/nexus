import { useQuery } from '@tanstack/react-query';
import { ensureHeritage, readTraveller } from '../offline/xp-repo';
import { localDayKey } from '../lib/format';
import { useRefreshLocalOnSync } from './useRefreshLocalOnSync';

// Story 31.1 — the journey, derived from the phone's ledger (works offline).
// The scanner and the sync invalidate ['xp'].
export function useTraveller() {
  useRefreshLocalOnSync();
  const today = localDayKey();
  return useQuery({
    queryKey: ['xp', 'traveller', today],
    queryFn: async () => {
      await ensureHeritage(today);
      return readTraveller(today);
    },
  });
}
