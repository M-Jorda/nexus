import { useEffect } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { onSyncStateChange } from '../offline/sync-executor';

// Epic 26: the local-first screens re-read their tables after every finished
// sync run (the pull may have brought the server's changes — a socle checked
// by its rule, an edit from elsewhere). One listener for the whole app, as
// useTraining.ts does for training.
// ['memoire'] covers the recipe drafts and the Mémoire (tasks, places, facts,
// cards); the Voie screens under it still read from the PC and refresh along.
const LOCAL_FIRST_KEYS = [
  ['habits'],
  ['calendar'],
  ['recipes'],
  ['favorite-foods'],
  ['memoire'],
  ['people'],
  ['weight'],
  ['notes'],
  ['dreams'],
  ['activity'],
  ['energy-ratings'],
  ['nutrition'],
  ['events'],
  ['note-genres'],
  ['xp'],
] as const;

let subscribedClient: QueryClient | null = null;

export function useRefreshLocalOnSync(): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (subscribedClient === queryClient) return;
    subscribedClient = queryClient;
    onSyncStateChange((state) => {
      if (state === 'syncing') return;
      for (const queryKey of LOCAL_FIRST_KEYS) {
        void queryClient.invalidateQueries({ queryKey: [...queryKey] }, { cancelRefetch: false });
      }
    });
  }, [queryClient]);
}
