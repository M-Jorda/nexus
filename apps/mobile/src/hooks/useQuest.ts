import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { onQuestChanged, readQuestView } from '../offline/xp-quest-repo';
import { localDayKey } from '../lib/format';
import { useRefreshLocalOnSync } from './useRefreshLocalOnSync';

// Story 31.4 — the week's quest and boss, derived from the phone's data (works
// offline). The scanner and the sync invalidate ['xp'], accepting or ignoring a
// quest invalidates it through onQuestChanged.
export function useQuest() {
  useRefreshLocalOnSync();
  const queryClient = useQueryClient();
  useEffect(() => onQuestChanged(() => void queryClient.invalidateQueries({ queryKey: ['xp'] })), [queryClient]);
  const today = localDayKey();
  return useQuery({ queryKey: ['xp', 'quest', today], queryFn: () => readQuestView(today) });
}
