import { create } from 'zustand';

// Mel, 2026-11-30 — « si je retourne sur l'app et que je reviens sur la
// session, des fois le chrono s'est arrêté »: a set's chrono kept outside the
// session screen (as the rest), so leaving it no longer stops the chrono.
// Keyed by the session's exercise entry; times are timestamps, so the time
// shown is right again as soon as the screen is back.
export interface SetClockRun {
  setId: string;
  index: number;
  // ms since epoch.
  start: number;
  // The minuteur's duration (s); null: counting up.
  target: number | null;
  // Story 30.2, list mode: « Enchaîner » — on to the next exercise's timer.
  chain?: boolean;
}

interface SetClockState {
  runs: Record<string, SetClockRun>;
  start: (key: string, run: SetClockRun) => void;
  stop: (key: string) => void;
}

export const useSetClockStore = create<SetClockState>((set, get) => ({
  runs: {},
  start: (key, run) => set({ runs: { ...get().runs, [key]: run } }),
  stop: (key) => {
    const { [key]: _gone, ...rest } = get().runs;
    set({ runs: rest });
  },
}));
