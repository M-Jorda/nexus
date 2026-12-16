import { Appearance, Platform } from 'react-native';
import { database } from '../offline/database';

const APPEARANCE_KEY = 'ui.appearance';

// Réglages → Apparence (DL-V2-21): Sombre / Clair / Comme le téléphone.
// A phone preference, kept in WatermelonDB's local storage — not synced.
export type AppearancePref = 'dark' | 'light' | 'system';

// Dark is the default surface of NEXUS v2 (DL-V2-9) — also when the stored
// value is missing or unreadable.
export const DEFAULT_APPEARANCE: AppearancePref = 'dark';

function isAppearancePref(value: unknown): value is AppearancePref {
  return value === 'dark' || value === 'light' || value === 'system';
}

export async function getAppearance(): Promise<AppearancePref> {
  const raw = await database.localStorage.get<string>(APPEARANCE_KEY);
  return isAppearancePref(raw) ? raw : DEFAULT_APPEARANCE;
}

export async function setAppearance(pref: AppearancePref): Promise<void> {
  await database.localStorage.set(APPEARANCE_KEY, pref);
}

// App-level override: useColorScheme() — hence useTheme() — and native
// elements (Alerts, pickers) all follow it. 'unspecified' removes the
// override: on RN 0.85.3 it is the only value the Android module maps to
// MODE_NIGHT_FOLLOW_SYSTEM ('auto', documented for newer RN, is not handled).
export function applyAppearance(pref: AppearancePref): void {
  // The web demo follows the browser (no override there).
  if (Platform.OS === 'web') return;
  Appearance.setColorScheme(pref === 'system' ? 'unspecified' : pref);
}

// For code that cannot rely on the app-level override (home-screen widgets
// render headless, possibly before the app's bootstrap ran).
export function resolveScheme(pref: AppearancePref, systemScheme: string | null | undefined): 'light' | 'dark' {
  if (pref === 'system') return systemScheme === 'light' ? 'light' : 'dark';
  return pref;
}
