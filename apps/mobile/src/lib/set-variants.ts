import { database } from '../offline/database';

// Mel, 2026-10-23 — a set's variant: harder without more reps. Two to start
// with, and the ones Mel adds (kept on the phone, offered from then on).
export const DEFAULT_VARIANTS = ['Tempo 3-2-1', '1½'] as const;

const KEY = 'training.variants';

export async function getVariants(): Promise<string[]> {
  try {
    const raw = await database.localStorage.get<string>(KEY);
    const added = raw ? (JSON.parse(raw) as unknown) : [];
    const own = Array.isArray(added) ? added.filter((name): name is string => typeof name === 'string') : [];
    return [...DEFAULT_VARIANTS, ...own.filter((name) => !(DEFAULT_VARIANTS as readonly string[]).includes(name))];
  } catch {
    return [...DEFAULT_VARIANTS];
  }
}

// Returns the cleaned name ('' when empty).
export async function addVariant(raw: string): Promise<string> {
  const name = raw.trim().normalize('NFC').slice(0, 40);
  if (!name) return '';
  const all = await getVariants();
  if (!all.includes(name)) {
    const own = all.filter((item) => !(DEFAULT_VARIANTS as readonly string[]).includes(item));
    await database.localStorage.set(KEY, JSON.stringify([...own, name]));
  }
  return name;
}

export async function removeVariant(name: string): Promise<void> {
  const own = (await getVariants()).filter(
    (item) => item !== name && !(DEFAULT_VARIANTS as readonly string[]).includes(item),
  );
  await database.localStorage.set(KEY, JSON.stringify(own));
}
