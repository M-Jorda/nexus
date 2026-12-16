import { create } from 'zustand';
import { database } from '../offline/database';
import { EDITION } from '../features';

// Mel, 2026-11-04 (NEXUS Alpha) — « Avant de commencer »: not medical advice,
// 18 or older. Asked once per phone, before anything else, in NEXUS Alpha
// only (Mel's own NEXUS never asks). Read at boot with the appearance and the
// language (no wait added). A new version of the text asks again (KEY).

const KEY = 'ui.consent.v1';

interface ConsentState {
  accepted: boolean;
  hydrate: () => Promise<void>;
  accept: () => Promise<void>;
}

export const useConsentStore = create<ConsentState>((set) => ({
  accepted: EDITION !== 'alpha',
  hydrate: async () => {
    if (EDITION !== 'alpha') return;
    try {
      const raw = await Promise.race([
        database.localStorage.get<string>(KEY),
        new Promise<null>((done) => setTimeout(() => done(null), 1000)),
      ]);
      if (raw) set({ accepted: true });
    } catch {
      // Unreadable: asked again (harmless).
    }
  },
  accept: async () => {
    set({ accepted: true });
    await database.localStorage.set(KEY, new Date().toISOString()).catch(() => undefined);
  },
}));
