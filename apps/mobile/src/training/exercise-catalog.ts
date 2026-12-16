import { aiJson } from '../ai/ai-json';
import { database } from '../offline/database';
import { L, locale } from '../i18n';
import { aiLanguage } from '../i18n/ai-language';

// Mel, 2026-10-06 — an exercise's entry in free-exercise-db (public domain),
// fetched only when Mel opens the exercise for more: its two photos (start
// and end), level, equipment and instructions — translated into French by
// the AI once, then kept on the phone.

const BASE = 'https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises';
const CACHE_PREFIX = 'catalog.entry.';
// Mel, 2026-11-04 — the sheet in the language in use: French kept under its
// old key, the others under their own.
const cacheKey = (id: string): string => `${CACHE_PREFIX}${locale() === 'fr' ? '' : `${locale()}.`}${id}`;

// The CDN answered, without this exercise: not a connection problem.
class HttpError extends Error {}
const FETCH_TIMEOUT_MS = 15_000;

export interface CatalogEntry {
  id: string;
  name: string;
  level: string | null;
  equipment: string | null;
  instructions: string[];
  // Full URLs, loaded only when shown.
  images: string[];
  // false: the English text (the AI couldn't translate it this time).
  french: boolean;
}

interface RawEntry {
  name?: string;
  level?: string | null;
  equipment?: string | null;
  instructions?: string[];
  images?: string[];
}

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    name: { type: 'STRING' },
    level: { type: 'STRING' },
    equipment: { type: 'STRING' },
    instructions: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['name', 'level', 'equipment', 'instructions'],
};

async function fetchRaw(id: string): Promise<RawEntry> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(`${BASE}/${encodeURIComponent(id)}.json`, { signal: controller.signal });
    if (!res.ok) throw new HttpError(L().sport.catalog.notFound(res.status));
    return (await res.json()) as RawEntry;
  } catch (err) {
    throw err instanceof HttpError ? err : new Error(L().sport.catalog.offline);
  } finally {
    clearTimeout(timer);
  }
}

export async function loadCatalogEntry(id: string): Promise<CatalogEntry> {
  const cached = await database.localStorage.get<string>(cacheKey(id)).catch(() => null);
  if (typeof cached === 'string') {
    try {
      return JSON.parse(cached) as CatalogEntry;
    } catch {
      // Re-read below.
    }
  }
  const raw = await fetchRaw(id);
  const english: CatalogEntry = {
    id,
    name: raw.name ?? id.replace(/_/g, ' '),
    level: raw.level ?? null,
    equipment: raw.equipment ?? null,
    instructions: (raw.instructions ?? []).filter((line) => line.trim()),
    images: (raw.images ?? []).map((path) => `${BASE}/${path.split('/').map(encodeURIComponent).join('/')}`),
    french: false,
  };
  // The database is in English: nothing to translate.
  if (locale() === 'en') return english;
  try {
    const { value } = await aiJson(
      `Traduis en ${aiLanguage()} cette fiche d'exercice de musculation, fidèlement, sans rien ajouter. Garde une consigne par élément, dans l'ordre ; "level" et "equipment" en un ou deux mots (ex. en français : « débutant », « barre »).
${JSON.stringify({ name: english.name, level: english.level, equipment: english.equipment, instructions: english.instructions })}`,
      `Tu traduis des fiches techniques de musculation en ${aiLanguage()} courant, avec le vocabulaire des salles de sport.`,
      SCHEMA,
    );
    const answer = (value ?? {}) as Record<string, unknown>;
    const instructions = Array.isArray(answer.instructions)
      ? answer.instructions.filter((line): line is string => typeof line === 'string' && !!line.trim())
      : [];
    if (typeof answer.name !== 'string' || instructions.length === 0) return english;
    const french: CatalogEntry = {
      ...english,
      name: answer.name.trim(),
      level: typeof answer.level === 'string' ? answer.level.trim() : english.level,
      equipment: typeof answer.equipment === 'string' ? answer.equipment.trim() : english.equipment,
      instructions,
      french: true,
    };
    // Kept once translated; the English one is fetched again next time.
    await database.localStorage.set(cacheKey(id), JSON.stringify(french)).catch(() => undefined);
    return french;
  } catch {
    return english;
  }
}
