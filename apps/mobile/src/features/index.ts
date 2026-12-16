// Mel, 2026-11-04 — « lister toutes les features pour bien les découper… on
// enlève juste l'appel de la feature et c'est fini »: the features of the
// inventory (_bmad-output/planning-artifacts/feature-inventory/), each one
// switched on or off. Two levels:
// - the build: EXPO_PUBLIC_NEXUS_EDITION, replaced by its value when the app
//   is bundled — « full » (Mel's NEXUS, everything) or « alpha » (NEXUS Alpha:
//   meals, weight, energy, sport, Cap, and the assistant to say them). Nothing is computed at launch.
// - the account (later, with the testers' accounts): what Mel opens to each
//   tester, within what the build carries (setAccountFeatures).
// The core (login, sync, settings, AI routing, home) is not a feature: it is
// always there.

export const FEATURES = [
  'repas',
  'poids',
  'energie',
  'sport',
  'notes',
  'reves',
  'journal',
  'memoire',
  'calendrier',
  'cap',
  'habitudes',
  'savoir',
  'assistant',
  'coach',
  'dictee',
  'fichiers',
  'graphe',
] as const;

export type FeatureId = (typeof FEATURES)[number];

export type Edition = 'full' | 'alpha' | 'demo';

const BUILT = process.env.EXPO_PUBLIC_NEXUS_EDITION;
export const EDITION: Edition = BUILT === 'alpha' || BUILT === 'demo' ? BUILT : 'full';

const IN_EDITION: Record<Edition, ReadonlySet<FeatureId>> = {
  full: new Set(FEATURES),
  // Mel, 2026-11-04: with the assistant, for meals said aloud; and the sport
  // (« Oui, ajoute le Sport à l'Alpha »). Its planned sessions are calendar
  // events, read and written by the sport itself (no Calendrier tab needed).
  // Mel, 2026-11-05 — « je veux l'onglet Cap dans Alpha »: its projects
  // (Mémoire's tasks), habits and notes are synced data it shows itself; the
  // evening review already hides what needs Mémoire or Journal.
  alpha: new Set<FeatureId>(['repas', 'poids', 'energie', 'sport', 'cap', 'assistant']),
  // Mel, 2026-11-07 — the web demo on Mel's website: the Alpha without its
  // assistant (no AI on a public page), no account, nothing kept.
  demo: new Set<FeatureId>(['repas', 'poids', 'energie', 'sport', 'cap']),
};

let account: ReadonlySet<FeatureId> | null = null;

// The features of the signed-in account (null: all those of the build).
export function setAccountFeatures(features: readonly FeatureId[] | null): void {
  account = features ? new Set(features) : null;
}

export function isOn(feature: FeatureId): boolean {
  return IN_EDITION[EDITION].has(feature) && (account === null || account.has(feature));
}

// The tabs (app/(tabs)) and the features behind them: a tab shows when one of
// its features is on. « index » (Aujourd'hui) and « menu » are the core.
const TAB_FEATURES: Record<string, readonly FeatureId[]> = {
  voies: ['cap'],
  sante: ['repas', 'poids', 'energie'],
  sport: ['sport'],
  esprit: ['notes'],
  savoir: ['savoir'],
};

export function isTabOn(tab: string): boolean {
  const features = TAB_FEATURES[tab];
  return !features || features.some(isOn);
}
