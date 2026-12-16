import { create } from 'zustand';
import { database } from '../offline/database';
import type { SessionMeasure } from '../lib/session-progress';

// Mel, 2026-10-21 — v2: % (every exercise) by default, once.
const KEY = 'ui.sessionMeasure.v2';

function isMeasure(value: unknown): value is SessionMeasure {
  return value === 'volume' || value === 'force' || value === 'percent';
}

interface SessionMeasureState {
  measure: SessionMeasure;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  choose: (measure: SessionMeasure) => void;
}

// "Vol · Force · %" (DL-V2-17/27): shared by the Accueil tile and the Sport
// card, remembered between launches on this phone (not synced).
export const useSessionMeasureStore = create<SessionMeasureState>((set, get) => ({
  measure: 'percent',
  hydrated: false,
  hydrate: async () => {
    if (get().hydrated) return;
    try {
      const stored = await database.localStorage.get<string>(KEY);
      // Mel may have chosen a measure while this was loading: keep it.
      if (get().hydrated) return;
      set({ measure: isMeasure(stored) ? stored : 'percent', hydrated: true });
    } catch {
      set({ hydrated: true });
    }
  },
  choose: (measure) => {
    set({ measure, hydrated: true });
    void database.localStorage.set(KEY, measure).catch(() => undefined);
  },
}));
