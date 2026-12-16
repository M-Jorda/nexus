// Mel, 2026-10-21 — « je demande mon num de NIE, l'assistant ne le trouve
// pas »: the words of a question looked for in the notes (the assistant and
// the chat away from the PC). 3-letter words count too (NIE, RIB, TVA,
// CAF…), but the small everyday ones don't; a few short forms are spelled
// out; a short word must stand as a word (« nie » is not in « manier »).

export const fold = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '');

// Everyday 3-letter words (folded) that say nothing about what to look for.
const SHORT_STOP = new Set(
  'les des une est son ses sur par pas qui que mon ton mes tes nos vos aux ont ete dit oui non bon peu car ici toi moi lui eux vas fai fais sais ceux tel quel'
    .split(' ')
    .map(fold),
);

// Short forms as Mel writes or dictates them → the word the notes hold.
const SPELLED: Record<string, string> = {
  num: 'numero',
  'n°': 'numero',
  tel: 'telephone',
  tél: 'telephone',
  rdv: 'rendez-vous',
  adr: 'adresse',
};

const SHORTEST = 3;
const LONG = 4;

// The words of `value` worth looking for, folded, each once.
export function searchWords(value: string, stop: ReadonlySet<string>): string[] {
  const words: string[] = [];
  for (const raw of value.toLowerCase().split(/[^\p{L}\p{N}°@-]+/u)) {
    const spelled = SPELLED[raw];
    const word = fold(spelled ?? raw).replace(/^-+|-+$/g, '');
    if (word.length < SHORTEST || stop.has(word)) continue;
    if (word.length < LONG && SHORT_STOP.has(word)) continue;
    words.push(word);
  }
  return [...new Set(words)];
}

const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Whether the folded text holds the word: anywhere for a long one, as a
// whole word for a short one.
export function holdsWord(foldedText: string, word: string): boolean {
  if (word.length >= LONG) return foldedText.includes(word);
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escape(word)}($|[^\\p{L}\\p{N}])`, 'u').test(foldedText);
}
