import type { SavedSuperset } from '@nexus/types';
import { useMe, useUpdatePersonalInfo } from './useUser';
import { withSaved } from '../lib/saved-supersets';

// Mel, 2026-11-04 — the saved supersets live in the profile (personalInfo):
// kept on the phone at once, sent to the PC when it answers (useUser.ts).
export function useSavedSupersets() {
  const { data: me } = useMe();
  const update = useUpdatePersonalInfo();
  const list = me?.personalInfo?.savedSupersets ?? [];
  return {
    list,
    save: (saved: SavedSuperset) => update.mutate({ savedSupersets: withSaved(list, saved) }),
    remove: (id: string) => update.mutate({ savedSupersets: list.filter((item) => item.id !== id) }),
  };
}
