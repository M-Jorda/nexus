import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as energyRepo from '../offline/energy-repo';
import { requestSessionRoute } from '../lib/health-connect';
import { pushHealthActivity } from '../offline/health-sync';
import { canReachPc } from '../offline/can-reach-pc';

// Mel, 2026-09-30 — the outings, read on the phone (health-sync.ts keeps them).
const KEY = ['outings'];

export function useOutings() {
  return useQuery({ queryKey: KEY, queryFn: energyRepo.listOutings });
}

export function useOuting(id: string) {
  return useQuery({ queryKey: [...KEY, id], queryFn: () => energyRepo.getOuting(id) });
}

// Health Connect's own dialog, from a tap: the route is kept here and sent to
// the PC right away when it is in reach. false: refused, or no route.
export function useRequestRoute() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string): Promise<boolean> => {
      const route = await requestSessionRoute(id);
      if (!route) return false;
      await energyRepo.saveOutingRoute(id, route);
      if (canReachPc()) void pushHealthActivity({ force: true });
      return true;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}
