import { create } from 'zustand';
import { DEFAULT_SPACE, getStartSpace, setStartSpace, type Space } from '../lib/space-prefs';

interface SpaceState {
  // The world shown now: its tabs in the bar, its colors everywhere.
  space: Space;
  // The one NEXUS opens on (Réglages).
  startSpace: Space;
  hydrate: () => Promise<void>;
  setSpace: (space: Space) => void;
  chooseStart: (space: Space) => Promise<void>;
}

// Mel, 2026-10-10 — the two worlds of NEXUS; useTheme() reads `space`, so a
// switch recolors every mounted screen at once.
export const useSpaceStore = create<SpaceState>((set) => ({
  space: DEFAULT_SPACE,
  startSpace: DEFAULT_SPACE,
  hydrate: async () => {
    let start = DEFAULT_SPACE;
    try {
      // Bounded like the appearance: boot waits on it before the splash hides.
      start = await Promise.race([
        getStartSpace(),
        new Promise<Space>((resolve) => setTimeout(() => resolve(DEFAULT_SPACE), 1000)),
      ]);
    } catch {
      // Unreadable local storage → Corps.
    }
    set({ space: start, startSpace: start });
  },
  setSpace: (space) => set({ space }),
  chooseStart: async (space) => {
    set({ startSpace: space });
    try {
      await setStartSpace(space);
    } catch {
      // Not persisted: kept for this session.
    }
  },
}));
