import { create } from 'zustand';
import { database } from '../offline/database';
import { isLocale, locale, phoneLocale, switchLocale, type Locale } from '../i18n';
import { isWeightUnit, phoneWeightUnit, setWeightUnit, weightUnit, type WeightUnit } from '../lib/units';

// Mel, 2026-11-04 — Réglages → Langue: a phone preference (not synced), like
// the appearance. « Comme le téléphone » by default. Read at boot together
// with the appearance (app/_layout.tsx), so it adds no wait; changing it
// re-renders the whole app once (the root is keyed on `locale`).

const KEY = 'ui.locale';
// Mel, 2026-11-04 — kg or lb, read with the language (no wait added). Unset:
// by the phone's region.
const UNIT_KEY = 'ui.weightUnit';

export type LocalePref = Locale | 'phone';

interface LocaleState {
  pref: LocalePref;
  // The language in use (the pref resolved).
  locale: Locale;
  unit: WeightUnit;
  hydrate: () => Promise<void>;
  choose: (pref: LocalePref) => Promise<void>;
  chooseUnit: (unit: WeightUnit) => Promise<void>;
}

const resolve = (pref: LocalePref): Locale => (pref === 'phone' ? phoneLocale() : pref);

export const useLocaleStore = create<LocaleState>((set) => ({
  pref: 'phone',
  locale: locale(),
  unit: weightUnit(),
  hydrate: async () => {
    let pref: LocalePref = 'phone';
    let unit = phoneWeightUnit();
    try {
      const [raw, rawUnit] = await Promise.race([
        Promise.all([database.localStorage.get<string>(KEY), database.localStorage.get<string>(UNIT_KEY)]),
        new Promise<[null, null]>((done) => setTimeout(() => done([null, null]), 1000)),
      ]);
      if (isLocale(raw)) pref = raw;
      if (isWeightUnit(rawUnit)) unit = rawUnit;
    } catch {
      // Unreadable: the phone's language and region.
    }
    switchLocale(resolve(pref));
    setWeightUnit(unit);
    set({ pref, locale: resolve(pref), unit });
  },
  choose: async (pref) => {
    switchLocale(resolve(pref));
    set({ pref, locale: resolve(pref) });
    await (pref === 'phone' ? database.localStorage.remove(KEY) : database.localStorage.set(KEY, pref)).catch(
      () => undefined,
    );
  },
  chooseUnit: async (unit) => {
    setWeightUnit(unit);
    set({ unit });
    await database.localStorage.set(UNIT_KEY, unit).catch(() => undefined);
  },
}));
