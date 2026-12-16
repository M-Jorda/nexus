import type { Strings } from './fr';

// Mel, 2026-11-04 — « l'app doit être utilisable en fr/en/sp minimum », with
// « aucun impact sur la vitesse de chargement »: no library. Each language is
// a typed object (fr gives the shape; en and es must have every key, or the
// build fails), read directly — `L().repas.title`, `L().repas.added(3)` — so
// nothing is parsed when a screen draws. Only the language in use is loaded
// (lazy require). Known at once from the phone, before anything is read; the
// one chosen in Réglages comes with the appearance at boot (locale.store.ts).

export type Locale = 'fr' | 'en' | 'es';
export const LOCALES: readonly Locale[] = ['fr', 'en', 'es'];

// The language as a BCP 47 tag, for Intl (numbers, dates).
const TAGS: Record<Locale, string> = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES' };

function load(locale: Locale): Strings {
  switch (locale) {
    case 'en':
      return (require('./en') as { en: Strings }).en;
    case 'es':
      return (require('./es') as { es: Strings }).es;
    default:
      return (require('./fr') as { fr: Strings }).fr;
  }
}

export function isLocale(value: unknown): value is Locale {
  return value === 'fr' || value === 'en' || value === 'es';
}

// The phone's language when NEXUS speaks it, else French.
export function phoneLocale(): Locale {
  try {
    const language = Intl.DateTimeFormat().resolvedOptions().locale.slice(0, 2).toLowerCase();
    return isLocale(language) ? language : 'fr';
  } catch {
    return 'fr';
  }
}

let current: Locale = phoneLocale();
let strings: Strings | null = null;

export function locale(): Locale {
  return current;
}

export function localeTag(): string {
  return TAGS[current];
}

// The texts of the language in use.
export function L(): Strings {
  strings ??= load(current);
  return strings;
}

// Called by the locale store only (it re-renders the app after).
export function switchLocale(next: Locale): void {
  if (next === current && strings) return;
  current = next;
  strings = null;
}
