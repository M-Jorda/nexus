import { create } from 'zustand';
import * as secureStore from '../lib/secure-store';
import { parseLayout, resolveLayout, type AccueilLayout } from '../lib/accueil-layout';

interface AccueilState {
  // Null until read from the phone; the screen shows the default meanwhile.
  layout: AccueilLayout | null;
  hydrate: (registry: string[], defaults?: readonly string[], top?: readonly string[]) => Promise<void>;
  setCards: (cards: string[], registry: string[]) => void;
}

// Mel, 2026-09-27 — which Accueil cards show, in which order. Kept on the
// phone (expo-secure-store, like the PC address): it's this device's screen.
export const useAccueilStore = create<AccueilState>((set) => ({
  layout: null,
  hydrate: async (registry, defaults, top) => {
    const stored = parseLayout(await secureStore.getAccueilLayout().catch(() => null));
    set({ layout: resolveLayout(stored, registry, defaults, 'today', top) });
  },
  setCards: (cards, registry) => {
    const layout = { cards, known: registry };
    set({ layout });
    void secureStore.setAccueilLayout(JSON.stringify(layout)).catch(() => undefined);
  },
}));
