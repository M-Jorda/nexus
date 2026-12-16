import type { Digest, DigestArticle, DigestTopic } from '@nexus/types';

// Mel, 2026-11-11 — the dev digest's sections: an emoji each (the per-module
// colours are retired, DL-V2-25), the accent for what is selected / unread.
export const TOPIC_EMOJI: Record<DigestTopic, string> = {
  embedded: '🔌',
  systems: '⚙️',
  cpp: '💻',
  gamedev: '🎮',
  ai: '🧠',
  xr: '🥽',
  hpc: '🧮',
  web: '🌐',
  security: '🔒',
  opensource: '📦',
  tech: '📰',
  discovery: '🔭',
  career: '💼',
  law: '⚖️',
};

export const topicOf = (article: DigestArticle): DigestTopic => article.topic ?? 'tech';

// Mel, 2026-11-12 — « on garde l'ordre du mail »: the detailed subjects, then
// the brèves, each in the e-mails' order. Indexes into `digest.articles`.
export function readingOrder(digest: Digest): number[] {
  const indexes = digest.articles.map((_, index) => index);
  return [
    ...indexes.filter((index) => digest.articles[index]!.kind !== 'brief'),
    ...indexes.filter((index) => digest.articles[index]!.kind === 'brief'),
  ];
}

// Everything the reading page shows, as words.
export function articleWords(article: DigestArticle): number {
  const text = [
    ...(article.sections ?? []).flatMap((section) => section.lines),
    ...(article.forYou ?? []),
    ...(article.words ?? []).flatMap((word) => [word.term, word.definition]),
    article.sections?.length ? '' : (article.summary ?? ''),
  ].join(' ');
  return text.split(/\s+/).filter(Boolean).length;
}

// About 200 words a minute; at least one.
export const readingMinutes = (article: DigestArticle): number => Math.max(1, Math.round(articleWords(article) / 200));
