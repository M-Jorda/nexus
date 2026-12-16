import { useSyncExternalStore } from 'react';
import { database } from '../offline/database';
import { replaceMisheard, type DictionaryWord } from './dictionary-text';

export { corrections, type DictionaryWord } from './dictionary-text';

// Mel, 2026-11-03 — « corriger les termes mal retranscrits, avec la
// possibilité d'entrer certains mots au dictionnaire, pour la prochaine
// fois »: Mel's own words (names, places, NEXUS's words) and how they were
// misheard. Gemini is told the words before it transcribes; what it still
// mishears the same way is replaced afterwards. Kept on the phone.

const KEY = 'dictation.dictionary';
const MAX_WORDS = 200;

let words: DictionaryWord[] = [];
let loaded: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function loadDictionary(): Promise<void> {
  loaded ??= database.localStorage
    .get<string>(KEY)
    .then((raw) => {
      const parsed = raw ? (JSON.parse(raw as string) as DictionaryWord[]) : [];
      words = Array.isArray(parsed) ? parsed.filter((entry) => typeof entry?.word === 'string') : [];
      emit();
    })
    .catch(() => undefined);
  return loaded;
}

function save(next: DictionaryWord[]): void {
  words = next.slice(0, MAX_WORDS);
  void database.localStorage.set(KEY, JSON.stringify(words)).catch(() => undefined);
  emit();
}

const fold = (text: string) => text.trim().toLocaleLowerCase('fr-FR');

// `heard`: what was transcribed instead (none: the word alone, given to Gemini).
export function addToDictionary(word: string, heard?: string): void {
  const clean = word.trim().replace(/\s+/g, ' ');
  if (!clean) return;
  const wrong = heard ? fold(heard) : '';
  const existing = words.find((entry) => entry.word === clean);
  const rest = words.filter((entry) => entry !== existing);
  const heardList = [...new Set([...(existing?.heard ?? []), ...(wrong && wrong !== fold(clean) ? [wrong] : [])])];
  save([{ word: clean, heard: heardList }, ...rest]);
}

export function removeFromDictionary(word: string): void {
  save(words.filter((entry) => entry.word !== word));
}

// For the transcription prompt.
export async function dictionaryHint(): Promise<string> {
  await loadDictionary();
  if (words.length === 0) return '';
  return `Mots propres à la personne, à écrire exactement ainsi quand ils sont dits : ${words.map((entry) => entry.word).join(', ')}.`;
}

// The misheard forms, replaced (whole words, any case).
export async function applyDictionary(text: string): Promise<string> {
  await loadDictionary();
  return replaceMisheard(text, words);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  void loadDictionary();
  return () => listeners.delete(listener);
}

export function useDictionary(): DictionaryWord[] {
  return useSyncExternalStore(subscribe, () => words);
}
