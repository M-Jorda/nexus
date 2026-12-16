// Pure text side of the dictation dictionary (src/lib/dictionary.ts).

export interface DictionaryWord {
  word: string;
  // Lower-cased wrong transcriptions, replaced by `word`.
  heard: string[];
}

const fold = (text: string) => text.trim().toLocaleLowerCase('fr-FR');

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The misheard forms, replaced (whole words, any case).
export function replaceMisheard(text: string, words: DictionaryWord[]): string {
  let result = text;
  for (const entry of words) {
    for (const wrong of entry.heard) {
      result = result.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(wrong)}(?![\\p{L}\\p{N}])`, 'giu'), entry.word);
    }
  }
  return result;
}

// What Mel changed between the transcript and the corrected text: each
// replaced passage (a few words at most), to offer « ajouter au dictionnaire ».
export function corrections(before: string, after: string): Array<{ heard: string; word: string }> {
  const a = before.split(/\s+/).filter(Boolean);
  const b = after.split(/\s+/).filter(Boolean);
  if (a.length > 1500 || b.length > 1500) return [];
  // Longest common subsequence of the words (bare of punctuation).
  const bare = (token: string) => fold(token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''));
  const rows = a.length + 1;
  const cols = b.length + 1;
  const table = new Uint16Array(rows * cols);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i * cols + j] =
        bare(a[i]!) === bare(b[j]!)
          ? table[(i + 1) * cols + j + 1]! + 1
          : Math.max(table[(i + 1) * cols + j]!, table[i * cols + j + 1]!);
    }
  }
  const found: Array<{ heard: string; word: string }> = [];
  let i = 0;
  let j = 0;
  let gapA: string[] = [];
  let gapB: string[] = [];
  const flush = () => {
    const heard = gapA.map(bare).filter(Boolean).join(' ');
    const word = gapB
      .map((token) => token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
      .filter(Boolean)
      .join(' ');
    if (heard && word && gapA.length <= 4 && gapB.length <= 4 && fold(word) !== heard) found.push({ heard, word });
    gapA = [];
    gapB = [];
  };
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && bare(a[i]!) === bare(b[j]!)) {
      flush();
      i++;
      j++;
    } else if (j < b.length && (i >= a.length || table[i * cols + j + 1]! >= table[(i + 1) * cols + j]!)) {
      gapB.push(b[j++]!);
    } else {
      gapA.push(a[i++]!);
    }
  }
  flush();
  const seen = new Set<string>();
  return found.filter((item) => {
    const key = `${item.heard}→${item.word}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
