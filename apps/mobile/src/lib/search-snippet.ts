// Story 28.2 — the phone's own search: folding and snippets (pure, tested
// apart from offline/notes-repo.ts).

// Lower case, accents off — one char per char for French text (é → e), so
// positions in the folded text are positions in the original.
export const fold = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '');
const MATCH_START = '\x01';
const MATCH_END = '\x02';

// The passage around the first match, matched words wrapped as the PC's
// search does (SearchResult.snippet).
export function snippetOf(text: string, words: string[]): string {
  const folded = fold(text);
  const first = Math.min(...words.map((word) => folded.indexOf(word)).filter((index) => index >= 0));
  const start = Math.max(0, first - 40);
  const end = Math.min(text.length, first + 120);
  const ranges: Array<[number, number]> = [];
  for (const word of words) {
    for (let at = folded.indexOf(word, start); at >= 0 && at < end; at = folded.indexOf(word, at + word.length)) {
      ranges.push([at, Math.min(end, at + word.length)]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  let out = start > 0 ? '…' : '';
  let cursor = start;
  for (const [from, to] of ranges) {
    if (from < cursor) continue;
    out += text.slice(cursor, from) + MATCH_START + text.slice(from, to) + MATCH_END;
    cursor = to;
  }
  return out + text.slice(cursor, end) + (end < text.length ? '…' : '');
}
