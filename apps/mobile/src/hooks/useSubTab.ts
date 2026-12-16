import { useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';

// Sub-tab of a space (Santé, Sport, Esprit). Kept in state so it survives
// switching bottom tabs (tab screens stay mounted); a `?tab=` link (Menu
// grid) overrides it. Links also carry a changing `n` so tapping the same
// Menu tile again re-selects its sub-tab after Mel moved elsewhere.
export function useSubTab<T extends string>(allowed: readonly T[], fallback: T): [T, (value: T) => void] {
  const { tab, n } = useLocalSearchParams<{ tab?: string; n?: string }>();
  const isAllowed = (value: string | undefined): value is T => value !== undefined && allowed.includes(value as T);
  const [value, setValue] = useState<T>(isAllowed(tab) ? tab : fallback);

  useEffect(() => {
    if (isAllowed(tab)) setValue(tab);
    // Deliberate dependencies: `allowed` is a constant per space.
  }, [tab, n]);

  return [value, setValue];
}
