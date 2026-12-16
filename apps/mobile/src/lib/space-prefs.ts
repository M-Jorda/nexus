import { database } from '../offline/database';
import { isTabOn } from '../features';

const START_SPACE_KEY = 'ui.startSpace';

// Mel, 2026-10-10 — one app, two worlds: Corps (Santé, Sport — the orange
// NEXUS) and Esprit (Notes, Savoir — lavender, bluish). Regard and Cap are
// common; the Menu is reached from each screen's header.
export type Space = 'corps' | 'esprit';

export const DEFAULT_SPACE: Space = 'corps';

// The tabs of each world, in the bar's order (left of the switch, right of it).
export const SPACE_TABS: Record<Space, readonly [string, string]> = {
  corps: ['sante', 'sport'],
  esprit: ['esprit', 'savoir'],
};

// Both worlds have a tab on (NEXUS Alpha has the body only).
export function twoWorlds(): boolean {
  return SPACE_TABS.corps.some(isTabOn) && SPACE_TABS.esprit.some(isTabOn);
}

// The world a tab belongs to; null for the common ones (Regard, Cap, Menu).
export function spaceOfTab(route: string): Space | null {
  if ((SPACE_TABS.corps as readonly string[]).includes(route)) return 'corps';
  if ((SPACE_TABS.esprit as readonly string[]).includes(route)) return 'esprit';
  return null;
}

function isSpace(value: unknown): value is Space {
  return value === 'corps' || value === 'esprit';
}

// Réglages → « Ouvrir NEXUS sur » — a phone preference, not synced.
export async function getStartSpace(): Promise<Space> {
  const raw = await database.localStorage.get<string>(START_SPACE_KEY);
  return isSpace(raw) ? raw : DEFAULT_SPACE;
}

export async function setStartSpace(space: Space): Promise<void> {
  await database.localStorage.set(START_SPACE_KEY, space);
}
