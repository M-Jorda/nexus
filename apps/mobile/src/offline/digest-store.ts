import * as SecureStore from 'expo-secure-store';
import type { Digest, DigestArticle, DigestTopic } from '@nexus/types';
import { database } from './database';
import { saveCard } from './memoire-repo';
import { geminiJson } from '../ai/gemini-direct';
import { guessTopic, parseStructuredDigest, type StructuredArticle } from '../lib/digest-format';
import { L } from '../i18n';
import {
  emailAsText,
  extractArticles,
  extractBrief,
  frenchPart,
  frenchText,
  linksOf,
  popularityOf,
  sourceOf,
} from '../lib/digest-parser';

// Mel, 2026-11-11 — « que ce soit le téléphone qui aille chercher les mails,
// au cas où le PC ne soit pas allumé »: the phone asks the relay (a Google
// Apps Script on digest@example.com, infrastructure/digest-relay)
// for the last two weeks' digests, reads each new one with Gemini and keeps
// them here. The PC plays no part.

// The relay's URL holds its secret key: in the secure store.
const RELAY_KEY = 'nexus_digest_relay_url';
const DIGESTS_KEY = 'digest.days';
const HISTORY_DAYS = 14;
// New days read by Gemini per refresh (the first one reads at most these).
const PER_SYNC = 3;
const TIMEOUT_MS = 25_000;
const MAX_EMAIL_CHARS = 24_000;

export const DIGEST_TOPICS: DigestTopic[] = [
  'embedded',
  'systems',
  'cpp',
  'gamedev',
  'ai',
  'xr',
  'hpc',
  'web',
  'security',
  'opensource',
  'tech',
  'discovery',
  'career',
  'law',
];

export class DigestRelayError extends Error {
  constructor(readonly kind: 'forbidden' | 'unreachable' | 'bad_url') {
    super(kind);
  }
}

export async function getRelayUrl(): Promise<string | null> {
  return SecureStore.getItemAsync(RELAY_KEY);
}

export async function setRelayUrl(url: string | null): Promise<void> {
  if (url) await SecureStore.setItemAsync(RELAY_KEY, url.trim());
  else await SecureStore.deleteItemAsync(RELAY_KEY);
}

export async function storedDigests(): Promise<Digest[]> {
  const raw = await database.localStorage.get<Digest[]>(DIGESTS_KEY);
  return Array.isArray(raw) ? raw : [];
}

async function store(digests: Digest[]): Promise<Digest[]> {
  const kept = [...digests].sort((a, b) => b.day.localeCompare(a.day)).slice(0, HISTORY_DAYS);
  await database.localStorage.set(DIGESTS_KEY, kept);
  return kept;
}

interface RelayMail {
  id: string;
  day: string;
  subject: string;
  receivedAt: string;
  html: string | null;
  text: string | null;
}

// `have`: the e-mails already read here — the relay sends only their identity.
async function askRelay(url: string, have: string[]): Promise<RelayMail[]> {
  if (!/^https:\/\/script\.google(usercontent)?\.com\//i.test(url)) throw new DigestRelayError('bad_url');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let body: { mails?: unknown; error?: unknown };
  const asked = have.length > 0 ? `${url}${url.includes('?') ? '&' : '?'}have=${have.map(encodeURIComponent).join(',')}` : url;
  try {
    const response = await fetch(asked, { signal: controller.signal });
    body = (await response.json()) as typeof body;
  } catch {
    throw new DigestRelayError('unreachable');
  } finally {
    clearTimeout(timer);
  }
  if (body.error) throw new DigestRelayError('forbidden');
  return (Array.isArray(body.mails) ? body.mails : []).filter(
    (mail): mail is RelayMail => !!mail && typeof mail.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(String(mail.day)),
  );
}

const ARTICLES_SCHEMA = {
  type: 'OBJECT',
  properties: {
    brief: { type: 'ARRAY', items: { type: 'STRING' } },
    articles: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          url: { type: 'STRING' },
          topic: { type: 'STRING', enum: DIGEST_TOPICS },
          summary: { type: 'STRING' },
          meta: { type: 'STRING', nullable: true },
        },
        required: ['title', 'url', 'topic', 'summary'],
      },
    },
  },
  required: ['articles'],
};

const READER_SYSTEM = `Tu lis l'e-mail d'une veille tech quotidienne et tu en sors le contenu, dans l'ordre de l'e-mail.
- brief : les lignes « En bref » du début de l'e-mail, telles quelles (sans puce) ; [] s'il n'y en a pas.
- articles, un par sujet (jamais deux fois le même) :
  - title : son titre (souvent un intertitre numéroté), sans le numéro devant ; en français s'il existe en français.
  - url : le lien de sa source, recopié exactement de l'e-mail (entre parenthèses après le nom de la source ; le premier s'il y en a plusieurs).
  - topic : embedded (embarqué, IoT, firmware, microcontrôleurs, robotique), systems (systèmes, noyaux, compilateurs, bas niveau, Rust), cpp (C/C++), gamedev (jeu vidéo, moteurs), ai (IA, modèles, agents, outils IA), xr (AR/VR, spatial computing), hpc (calcul haute performance, quantique), web (web, mobile, data), security (cybersécurité), opensource (outil ou projet libre), tech (autre actualité de l'IT) ; discovery pour l'item de la section « Découverte ».
  - summary : son résumé en français, repris en entier et fidèlement (y compris la phrase « Concrètement : » s'il y en a une) ; ne le raccourcis pas. Seulement s'il n'existe qu'en anglais, traduis-le fidèlement.
  - meta : sa popularité si l'e-mail la donne, sous la forme « 253 pts », sinon null.
Ignore les notes techniques, signatures, liens vers un site seul (ex. « dev.to ») et liens de désinscription.`;

// Gemini reads the e-mail (only links the e-mail really has are kept);
// without Gemini (no key, offline, a refusal) the generic reading.
async function readMail(mail: RelayMail): Promise<{ articles: DigestArticle[]; brief: string[] }> {
  const html = frenchPart(mail.html);
  const email = frenchText(emailAsText(html, mail.text)).slice(0, MAX_EMAIL_CHARS);
  const links = linksOf(mail.html, mail.text);
  try {
    const raw = (await geminiJson(email, READER_SYSTEM, ARTICLES_SCHEMA)) as { articles?: unknown; brief?: unknown };
    const seen = new Set<string>();
    const articles = (Array.isArray(raw.articles) ? raw.articles : []).flatMap((item): DigestArticle[] => {
      const { title, url, topic, summary, meta } = (item ?? {}) as Record<string, unknown>;
      if (typeof title !== 'string' || typeof url !== 'string' || !links.has(url) || seen.has(url)) return [];
      seen.add(url);
      return [
        {
          title: title
            .trim()
            .replace(/^\d+\s*[.)]\s*/, '')
            .slice(0, 200),
          url,
          source: sourceOf(url),
          topic: DIGEST_TOPICS.includes(topic as DigestTopic) ? (topic as DigestTopic) : 'tech',
          summary: typeof summary === 'string' && summary.trim() ? summary.trim().slice(0, 1_500) : null,
          meta: typeof meta === 'string' ? (popularityOf(meta) ?? (meta.trim().slice(0, 40) || null)) : null,
          keptCardId: null,
          readAt: null,
        },
      ];
    });
    const brief = (Array.isArray(raw.brief) ? raw.brief : [])
      .filter((line): line is string => typeof line === 'string' && line.trim().length > 0)
      .map((line) => line.trim().replace(/^[•·*–-]\s*/, ''))
      .slice(0, 5);
    if (articles.length > 0) return { articles: articles.slice(0, 20), brief };
  } catch {
    // The generic reading below.
  }
  return {
    articles: extractArticles(mail.html, mail.text).map(({ discovery, ...article }) => ({
      ...article,
      topic: discovery ? 'discovery' : null,
      keptCardId: null,
      readAt: null,
    })),
    brief: extractBrief(html),
  };
}

// Mel, 2026-11-12 — the new layout read as it is (digest-format.ts); only a
// detailed subject's topic is asked of the AI (the e-mail doesn't say it).
const TOPIC_SCHEMA = {
  type: 'OBJECT',
  properties: {
    topics: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { number: { type: 'INTEGER' }, topic: { type: 'STRING', enum: DIGEST_TOPICS } },
        required: ['number', 'topic'],
      },
    },
  },
  required: ['topics'],
};

const TOPIC_SYSTEM = `Pour chaque sujet d'une veille tech (numéro, titre, début du texte), donne sa rubrique :
embedded (embarqué, IoT, microcontrôleurs, robotique), systems (systèmes, noyaux, compilateurs, Rust, bas niveau), cpp (C/C++), gamedev (jeu vidéo, moteurs), ai (IA, modèles, agents), xr (AR/VR), hpc (calcul haute performance, quantique), web (web, mobile, data), security (cybersécurité, failles, attaques), opensource (projet libre, licences), career (métier, emploi), law (régulation, lois), tech (autre).`;

async function detailedTopics(articles: StructuredArticle[], ask: boolean): Promise<Map<StructuredArticle, DigestTopic>> {
  const topics = new Map<StructuredArticle, DigestTopic>();
  const open = articles.filter((article) => article.kind === 'detailed' && !article.topic);
  const textOf = (article: StructuredArticle) => article.sections.flatMap((section) => section.lines).join(' ');
  for (const article of open) topics.set(article, guessTopic(article.title, textOf(article)));
  if (!ask || open.length === 0) return topics;
  try {
    const list = open
      .map((article, i) => `${i + 1}. ${article.title} — ${textOf(article).slice(0, 300)}`)
      .join('\n');
    const raw = (await geminiJson(list, TOPIC_SYSTEM, TOPIC_SCHEMA)) as { topics?: unknown };
    for (const item of Array.isArray(raw.topics) ? raw.topics : []) {
      const { number, topic } = (item ?? {}) as { number?: unknown; topic?: unknown };
      const article = typeof number === 'number' ? open[number - 1] : undefined;
      if (article && DIGEST_TOPICS.includes(topic as DigestTopic)) topics.set(article, topic as DigestTopic);
    }
  } catch {
    // The words' guess stays.
  }
  return topics;
}

async function readStructured(
  mail: RelayMail,
  ask: boolean,
): Promise<{ articles: DigestArticle[]; brief: string[] } | null> {
  const parsed = parseStructuredDigest(mail.html);
  if (!parsed) return null;
  const topics = await detailedTopics(parsed.articles, ask);
  const articles = parsed.articles.map((article): DigestArticle => {
    const url = article.sources[0]?.url ?? '';
    return {
      title: article.title.slice(0, 300),
      url,
      source: sourceOf(url),
      topic: article.topic ?? topics.get(article) ?? 'tech',
      summary: null,
      meta: null,
      keptCardId: null,
      readAt: null,
      kind: article.kind,
      sections: article.sections,
      forYou: article.forYou.length > 0 ? article.forYou : null,
      words: article.words.length > 0 ? article.words : null,
      sources: article.sources,
      mailId: mail.id,
    };
  });
  return { articles, brief: parsed.essentiel };
}

const articleKey = (article: DigestArticle) => `${article.url}|${article.title}`;
// Test sends (« Dev Digest - TEST - … ») are never part of a day.
const isTest = (mail: RelayMail) => /\bTEST\b/.test(String(mail.subject ?? ''));

// Mel, 2026-11-12 — a day is every e-mail of that day (1/2 and 2/2, and a
// later send that completes an earlier one), in the order they arrived. Only
// e-mails not read yet are read; what was read or kept stays so.
export async function syncDigests(): Promise<Digest[]> {
  const url = await getRelayUrl();
  const digests = await storedDigests();
  if (!url) return digests;
  const byDay = new Map(digests.map((digest) => [digest.day, digest]));
  // Only days read the new way can do without their e-mails' content.
  const have = digests.flatMap((digest) => digest.mailIds ?? []);
  const mails = (await askRelay(url, have)).filter((mail) => !isTest(mail));
  const days = [...new Set(mails.map((mail) => mail.day))].sort().reverse().slice(0, HISTORY_DAYS);
  let asked = 0;
  for (const day of days) {
    const dayMails = mails
      .filter((mail) => mail.day === day)
      .sort((a, b) => String(a.receivedAt).localeCompare(String(b.receivedAt)));
    const known = byDay.get(day);
    const knownIds = known?.mailIds ?? null;
    if (knownIds ? dayMails.every((mail) => knownIds.includes(mail.id)) : known && dayMails.length === 1 && dayMails[0]!.id === known.id) {
      continue;
    }
    // A day read before the 12th's layout is read again, whole.
    const toRead = knownIds ? dayMails.filter((mail) => !knownIds.includes(mail.id)) : dayMails;
    const fresh: DigestArticle[] = [];
    const brief: string[] = [];
    const readIds: string[] = [];
    for (const mail of toRead) {
      if (!mail.html && !mail.text) continue;
      const structured = await readStructured(mail, asked < PER_SYNC);
      if (structured) {
        asked += 1;
        fresh.push(...structured.articles);
        brief.push(...structured.brief);
        readIds.push(mail.id);
        continue;
      }
      // The older layouts: the AI reading, a few e-mails per refresh.
      if (asked >= PER_SYNC) continue;
      asked += 1;
      const read = await readMail(mail);
      fresh.push(...read.articles.map((article) => ({ ...article, mailId: mail.id })));
      brief.push(...read.brief);
      readIds.push(mail.id);
    }
    if (readIds.length === 0) continue;
    const base = knownIds ? (known?.articles ?? []) : [];
    const before = new Map((known?.articles ?? []).map((article) => [articleKey(article), article]));
    const beforeByUrl = new Map((known?.articles ?? []).map((article) => [article.url, article]));
    const order = new Map(dayMails.map((mail, index) => [mail.id, index]));
    const seen = new Set<string>();
    const merged = [...base, ...fresh]
      .map((article, index) => ({ article, index }))
      .sort((a, b) => (order.get(a.article.mailId ?? '') ?? -1) - (order.get(b.article.mailId ?? '') ?? -1) || a.index - b.index)
      .map(({ article }) => article)
      .filter((article) => {
        const key = articleKey(article);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((article) => {
        const was = before.get(articleKey(article)) ?? beforeByUrl.get(article.url);
        return { ...article, readAt: was?.readAt ?? null, keptCardId: was?.keptCardId ?? null };
      });
    if (merged.length === 0) continue;
    const lines = [...(knownIds ? (known?.brief ?? []) : []), ...brief.map((line) => line.trim()).filter(Boolean)];
    const last = dayMails[dayMails.length - 1]!;
    byDay.set(day, {
      id: knownIds && known ? known.id : `digest-${day}`,
      day,
      subject: String(dayMails[0]?.subject ?? 'Dev digest').slice(0, 300),
      receivedAt: String(last.receivedAt ?? new Date().toISOString()),
      brief: lines.length > 0 ? [...new Set(lines)].slice(0, 12) : null,
      articles: merged,
      mailIds: [...new Set([...(knownIds ?? []), ...readIds])],
    });
  }
  return store([...byDay.values()]);
}

async function patchArticle(id: string, index: number, patch: (article: DigestArticle) => DigestArticle) {
  const digests = await storedDigests();
  return store(
    digests.map((digest) =>
      digest.id === id
        ? { ...digest, articles: digest.articles.map((article, i) => (i === index ? patch(article) : article)) }
        : digest,
    ),
  );
}

export async function markRead(id: string, index: number): Promise<Digest[]> {
  return patchArticle(id, index, (article) => ({ ...article, readAt: article.readAt ?? new Date().toISOString() }));
}

// Without the reading marks: `code` and **bold** as plain text.
const plainText = (text: string) => text.replace(/\*\*/g, '').replace(/`/g, '');

// "Garder": the article becomes a review card, made on the phone (synced).
// Mel, 2026-11-12 — one short card, read in ten seconds: the title, « Pour
// toi », the words to keep and the link; the full text stays a tap away.
export function cardBodyOf(article: DigestArticle): string {
  const t = L().accueil.digest.card;
  const link = `${t.link} (${article.sources?.[0]?.label ?? article.source}) : ${article.url}`;
  const parts: string[] = [];
  if (article.forYou?.length) parts.push(`${t.forYou} ${plainText(article.forYou.join(' '))}`);
  else if (article.kind === 'brief' && article.sections?.length)
    parts.push(plainText(article.sections.flatMap((section) => section.lines).join('\n')));
  else if (article.summary) parts.push(article.summary);
  if (article.words?.length) parts.push(`${t.words} ${article.words.map((word) => word.term).join(' · ')}`);
  parts.push(link);
  return parts.join('\n\n');
}

export async function keepArticle(id: string, index: number): Promise<Digest[]> {
  const article = (await storedDigests()).find((digest) => digest.id === id)?.articles[index];
  if (!article || article.keptCardId) return storedDigests();
  const cardId = await saveCard(undefined, {
    kind: 'notion',
    title: article.title.slice(0, 200),
    body: cardBodyOf(article),
    context: 'work',
    source: article.source.slice(0, 200) || null,
  });
  return patchArticle(id, index, (one) => ({ ...one, keptCardId: cardId }));
}
