import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { onChaptersChanged, readChapters } from '../offline/chapter-repo';
import { useRefreshLocalOnSync } from './useRefreshLocalOnSync';

// Story 31.5 — the journal of chapters, read from the phone (works offline). A
// chapter written by the scanner or pulled by the sync invalidates ['xp'].
export function useChapters() {
  useRefreshLocalOnSync();
  const queryClient = useQueryClient();
  useEffect(() => onChaptersChanged(() => void queryClient.invalidateQueries({ queryKey: ['xp'] })), [queryClient]);
  return useQuery({ queryKey: ['xp', 'chapters'], queryFn: readChapters });
}
