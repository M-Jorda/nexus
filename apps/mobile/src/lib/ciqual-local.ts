import type { IngredientResult } from '@nexus/types';
import { locale, type Locale } from '../i18n';

// Mel, 2026-09-26: the ANSES CIQUAL table (≈3 200 generic foods, per 100 g)
// ships in the app so a meal can be searched and logged away from the PC.
// The phone's own search, whether the PC answers or not (Mel, 2026-11-25:
// matched in every language, raw foods first). Regenerate the file from the
// API's CiqualFood table when it changes.
//
// Mel, 2026-11-04 (alpha in fr/en/es): the names in the app's language —
// English from CIQUAL itself (alim_nom_eng), Spanish translated from it; one
// name per food, in the same order as ciqual.json. Read at the first search
// only: nothing more at startup.

type Row = [name: string, calories: number, protein: number, carbs: number, fat: number];
const LIMIT = 15;

const searchKey = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '');

// « Raw » foods first, as the French « cru » (on the search keys: no accents).
const RAW: Record<Locale, RegExp> = {
  fr: /, crue?s?(,|$)/,
  en: /, raw(,|$)/,
  es: /, crud[oa]s?(,|$)/,
};

// Mel, 2026-11-25 (« qu'importe la langue de l'app, accès à toutes les
// langues »): a food is found by its name in any of the three — « pollo » in
// a French app too — and shown in the app's language.
const LANGUAGES: Locale[] = ['fr', 'en', 'es'];

function names(language: Locale): string[] | null {
  switch (language) {
    case 'en':
      return require('../data/ciqual-en.json') as string[];
    case 'es':
      return require('../data/ciqual-es.json') as string[];
    default:
      return null;
  }
}

interface Keyed {
  // The food's name in each language, as search keys (no accents).
  keys: Array<{ language: Locale; key: string }>;
  row: Row;
}

let keyed: Keyed[] | null = null;
function table(): Keyed[] {
  if (!keyed) {
    const rows = require('../data/ciqual.json') as Row[];
    const local = LANGUAGES.map((language) => ({ language, list: names(language) }));
    keyed = rows.map((row, index) => ({
      row,
      keys: local.map(({ language, list }) => ({ language, key: searchKey(list?.[index] ?? row[0]) })),
    }));
  }
  return keyed;
}

function nameIn(language: Locale, index: number, row: Row): string {
  return names(language)?.[index] ?? row[0];
}

// The foods whose name, in one of the languages, holds every word typed. Raw
// ones first (Mel, 2026-11-25: « les produits bruts avant les transformés »),
// then those whose name starts with the first word, then the shortest names. A
// food without any value (all at 0) isn't listed.
export function searchLocalCiqual(query: string): IngredientResult[] {
  const words = searchKey(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const language = locale();
  const first = words[0]!;
  const startsLater = new RegExp(`[ ,(]${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
  return table()
    .map(({ keys, row }, index) => {
      const match = keys.find(({ key }) => words.every((word) => key.includes(word)));
      if (!match || row.slice(1).every((value) => !value)) return null;
      const raw = keys.some(({ language: lang, key }) => RAW[lang].test(key));
      const position = match.key.startsWith(first) ? 0 : startsLater.test(match.key) ? 1 : 2;
      const name = nameIn(language, index, row);
      return { name, row, raw, position };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort(
      (a, b) =>
        Number(b.raw) - Number(a.raw) || a.position - b.position || a.name.length - b.name.length,
    )
    .slice(0, LIMIT)
    .map(({ name, raw, row: [, calories, protein, carbs, fat] }) => ({
      name,
      calories,
      protein,
      carbs,
      fat,
      source: 'ciqual' as const,
      ...(raw ? { raw: true } : {}),
    }));
}
