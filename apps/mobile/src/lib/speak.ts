import * as Speech from 'expo-speech';

// Mel, 2026-11-02 — « peut-être un audio ? »: a lesson read aloud by the
// phone's own voice (works without the PC). The code is left out: it does not
// read well.

// Android refuses longer texts (Speech.maxSpeechInputLength), so paragraph by paragraph.
const MAX_CHARS = Math.min(Speech.maxSpeechInputLength || 3500, 3500);

export function spokenText(parts: ReadonlyArray<string | null | undefined>): string {
  return parts
    .filter(Boolean)
    .join('\n\n')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/\[\[([^\]|]+)\|[^\]]+\]\]/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/[`*_]/g, '')
    .trim();
}

export function speechChunks(text: string, max = MAX_CHARS): string[] {
  const chunks: string[] = [];
  for (const paragraph of text.split(/\n\s*\n/)) {
    let rest = paragraph.trim();
    while (rest.length > max) {
      const cut = rest.lastIndexOf(' ', max);
      const at = cut > 0 ? cut : max;
      chunks.push(rest.slice(0, at));
      rest = rest.slice(at).trim();
    }
    if (rest) chunks.push(rest);
  }
  return chunks;
}

export function speakAll(text: string, language: string, onEnd: () => void): void {
  const chunks = speechChunks(text);
  if (chunks.length === 0) {
    onEnd();
    return;
  }
  chunks.forEach((chunk, index) =>
    Speech.speak(chunk, {
      language,
      onDone: index === chunks.length - 1 ? onEnd : undefined,
      onStopped: index === chunks.length - 1 ? onEnd : undefined,
      onError: onEnd,
    }),
  );
}

export function stopSpeaking(): void {
  void Speech.stop();
}
