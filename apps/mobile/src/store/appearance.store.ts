import { create } from 'zustand';
import {
  applyAppearance,
  DEFAULT_APPEARANCE,
  getAppearance,
  setAppearance,
  type AppearancePref,
} from '../lib/appearance-prefs';

interface AppearanceState {
  pref: AppearancePref;
  hydrate: () => Promise<void>;
  choose: (pref: AppearancePref) => Promise<void>;
}

// Réglages → Apparence held in JS state, so useTheme() re-renders every
// mounted screen when it changes. Appearance.setColorScheme() alone is not
// enough on RN 0.85.3: it emits no JS change event, and the native
// configuration change that follows can report the stale system scheme — the
// tabs mounted at startup stayed light in "Sombre". The native override is
// still applied, for Alerts and pickers.
export const useAppearanceStore = create<AppearanceState>((set) => ({
  pref: DEFAULT_APPEARANCE,
  hydrate: async () => {
    let pref = DEFAULT_APPEARANCE;
    try {
      // Bounded: boot waits on this before hiding the splash, so a local
      // storage that never answers must not keep the app on the splash.
      pref = await Promise.race([
        getAppearance(),
        new Promise<AppearancePref>((resolve) => setTimeout(() => resolve(DEFAULT_APPEARANCE), 1000)),
      ]);
    } catch {
      // Unreadable local storage → dark default.
    }
    applyAppearance(pref);
    set({ pref });
  },
  choose: async (pref) => {
    applyAppearance(pref);
    set({ pref });
    try {
      await setAppearance(pref);
    } catch {
      // Not persisted: the choice still applies for this session.
    }
  },
}));
