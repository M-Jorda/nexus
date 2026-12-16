import type { DigestSection, DigestSource, DigestTopic, DigestWord } from '@nexus/types';
import { decode, unwrapUrl } from './digest-parser';

// Mel, 2026-11-12 — the digest's layout since the 12th, read as it is (no
// AI: the text stays word for word). One send is one or two e-mails:
//   h2 « L'essentiel »      • lines
//   h2 « Sommaire »         (skipped: the list of titles stands for it)
//   h2 « Sujets détaillés » h3 "1. Titre", then <p><b>C'est quoi ?</b><br>…
//                           « Pour toi », « Mots à retenir », « Sources : » links
//   h2 « Brèves »           h3 rubrique, then <p><b>11. Titre.</b> lines<br>… links
// Anything else (an older layout) → null, and the AI reading takes over.

export interface StructuredArticle {
  kind: 'detailed' | 'brief';
  number: number | null;
  title: string;
  // From the brèves' rubric; null for a detailed subject (guessed after).
  topic: DigestTopic | null;
  sections: DigestSection[];
  forYou: string[];
  words: DigestWord[];
  sources: DigestSource[];
}

export interface StructuredMail {
  essentiel: string[];
  articles: StructuredArticle[];
}

const H2 = /<h2\b[^>]*>([\s\S]*?)<\/h2>/gi;
const ANCHOR = /<a\b[^>]*\bhref\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi;
const PARAGRAPH = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
const BR = /<br\s*\/?>/i;
// The e-mail's own notes ("Suite : les 20 brèves sont dans l'e-mail 2/2"),
// never part of a subject.
const MAIL_NOTE = /^(suite\s*:|partie \d\s*\/\s*\d|ce digest (complete|remplace))/;

// Without accents, lower case: "Sujets détaillés" → "sujets detailles".
const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

const tagless = (html: string): string =>
  decode(html.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();

// A line of the e-mail as text: `code` and **bold** kept, the rest plain.
export function inlineText(html: string): string {
  return decode(
    html
      .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_, inner: string) => `\u0001${inner.replace(/<[^>]*>/g, '')}\u0001`)
      .replace(/<(b|strong)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, _tag: string, inner: string) => `\u0002${inner}\u0002`)
      .replace(/<[^>]*>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .replace(/\u0001\s*([^\u0001]*?)\s*\u0001/g, (_, code: string) => (code ? `\`${code}\`` : ''))
    .replace(/\u0002\s*([^\u0002]*?)\s*\u0002/g, (_, bold: string) => (bold ? `**${bold}**` : ''))
    // A space left by a removed tag before , . ) (never one in French).
    .replace(/\s+([,)]|\.(?=\s|$))/g, '$1')
    .trim();
}

const linesOf = (html: string): string[] =>
  html
    .split(/<br\s*\/?>/i)
    .map(inlineText)
    .filter((line) => line.length > 0)
    // "• " the list mark, whatever the e-mail used.
    .map((line) => line.replace(/^[•·▪◦]\s*/, '• '));

function anchorsIn(html: string): { start: number; label: string; url: string }[] {
  return [...html.matchAll(ANCHOR)]
    .map((match) => ({ start: match.index ?? 0, label: tagless(match[3] ?? ''), url: unwrapUrl(match[2] ?? '') }))
    .filter((anchor) => /^https?:\/\//i.test(anchor.url) && anchor.label.length > 0);
}

// The links ending a brève ("… depuis. <a>Blog Godot</a> (source unique)"):
// the first link after which only links, "·" and a parenthesis remain.
function trailingSources(html: string): { body: string; sources: DigestSource[] } {
  const anchors = anchorsIn(html);
  for (const anchor of anchors) {
    const tail = html.slice(anchor.start);
    if (BR.test(tail)) continue;
    const rest = tagless(tail.replace(ANCHOR, ' '))
      .replace(/\([^)]*\)/g, '')
      .replace(/[\s·|,;.]/g, '');
    if (rest === '') {
      return {
        body: html.slice(0, anchor.start),
        sources: anchors.filter((one) => one.start >= anchor.start).map(({ label, url }) => ({ label, url })),
      };
    }
  }
  return { body: html, sources: [] };
}

// "• **Sel** : valeur aléatoire…" → { term: "Sel", definition: "valeur aléatoire…" }.
function wordOf(line: string): DigestWord | null {
  const text = line.replace(/^•\s*/, '');
  const bold = /^\*\*(.+?)\*\*\s*[:：]\s*(.+)$/.exec(text);
  if (bold) return { term: bold[1]!.trim(), definition: bold[2]!.trim() };
  const colon = /^([^:]{2,60}?)\s*:\s*(.+)$/.exec(text.replace(/\*\*/g, ''));
  return colon ? { term: colon[1]!.trim(), definition: colon[2]!.trim() } : null;
}

const numbered = (text: string): { number: number | null; title: string } => {
  const match = /^(\d+)\s*[.)]\s*(.+)$/.exec(text.trim());
  return match ? { number: Number(match[1]), title: match[2]!.trim() } : { number: null, title: text.trim() };
};

function detailed(segment: string): StructuredArticle[] {
  const heads = [...segment.matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3>/gi)];
  return heads.flatMap((head, index): StructuredArticle[] => {
    const { number, title } = numbered(tagless(head[1] ?? ''));
    if (title.length < 4) return [];
    const body = segment.slice((head.index ?? 0) + head[0].length, heads[index + 1]?.index ?? segment.length);
    const article: StructuredArticle = {
      kind: 'detailed',
      number,
      title,
      topic: null,
      sections: [],
      forYou: [],
      words: [],
      sources: [],
    };
    for (const paragraph of body.matchAll(PARAGRAPH)) {
      const inner = paragraph[1] ?? '';
      const text = tagless(inner);
      if (MAIL_NOTE.test(plain(text))) continue;
      if (/^sources?\s*:/i.test(text)) {
        article.sources.push(...anchorsIn(inner).map(({ label, url }) => ({ label, url })));
        continue;
      }
      const titled = /^\s*<(b|strong)\b[^>]*>([\s\S]*?)<\/\1>\s*<br\s*\/?>([\s\S]*)$/i.exec(inner);
      const heading = titled ? tagless(titled[2] ?? '').replace(/\s*:$/, '') : '';
      const lines = linesOf(titled ? (titled[3] ?? '') : inner);
      if (lines.length === 0) continue;
      const key = plain(heading);
      if (key.startsWith('pour toi')) article.forYou.push(...lines);
      else if (/^mots? a retenir/.test(key)) article.words.push(...lines.flatMap((line) => wordOf(line) ?? []));
      else if (!heading && article.sections.length > 0) article.sections[article.sections.length - 1]!.lines.push(...lines);
      else article.sections.push({ heading, lines });
    }
    return [article];
  });
}

function briefs(segment: string): StructuredArticle[] {
  const articles: StructuredArticle[] = [];
  let rubric = '';
  for (const match of segment.matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3>|<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
    if (match[1] !== undefined) {
      rubric = tagless(match[1]);
      continue;
    }
    const inner = match[2] ?? '';
    if (MAIL_NOTE.test(plain(tagless(inner)))) continue;
    const head = /^\s*<(b|strong)\b[^>]*>([\s\S]*?)<\/\1>([\s\S]*)$/i.exec(inner);
    const { number, title } = numbered(head ? tagless(head[2] ?? '') : '');
    const { body, sources } = trailingSources(head && number !== null ? (head[3] ?? '') : inner);
    const lines = linesOf(body);
    if (head && number !== null && title.length >= 4) {
      articles.push({
        kind: 'brief',
        number,
        title: title.replace(/\.$/, ''),
        topic: rubric ? topicOfRubric(rubric) : null,
        sections: lines.length > 0 ? [{ heading: '', lines }] : [],
        forYou: [],
        words: [],
        sources,
      });
    } else if (articles.length > 0 && lines.length > 0) {
      // A paragraph that goes on the brève above.
      const last = articles[articles.length - 1]!;
      if (last.sections[0]) last.sections[0].lines.push(...lines);
      else last.sections.push({ heading: '', lines });
      last.sources.push(...sources);
    }
  }
  return articles;
}

export function parseStructuredDigest(html: string | null): StructuredMail | null {
  if (!html) return null;
  const heads = [...html.matchAll(H2)];
  const mail: StructuredMail = { essentiel: [], articles: [] };
  let found = false;
  heads.forEach((head, index) => {
    const name = plain(tagless(head[1] ?? ''));
    const segment = html.slice((head.index ?? 0) + head[0].length, heads[index + 1]?.index ?? html.length);
    if (/^(l'essentiel|l’essentiel|en bref)$/.test(name)) {
      mail.essentiel.push(
        ...[...segment.matchAll(PARAGRAPH)]
          .flatMap((paragraph) => linesOf(paragraph[1] ?? ''))
          .map((line) => line.replace(/^•\s*/, '')),
      );
    } else if (/^sujets? detailles?$/.test(name)) {
      found = true;
      mail.articles.push(...detailed(segment));
    } else if (/^breves?$/.test(name)) {
      found = true;
      mail.articles.push(...briefs(segment));
    }
  });
  return found && mail.articles.length > 0 ? mail : null;
}

// The rubric a brève is filed under → the app's topic.
export function topicOfRubric(rubric: string): DigestTopic {
  const name = plain(rubric);
  if (/jeu|game/.test(name)) return 'gamedev';
  if (/\bia\b|intelligence|\bai\b/.test(name)) return 'ai';
  if (/embarqu|iot|robot|firmware/.test(name)) return 'embedded';
  if (/quanti|hpc|haute performance/.test(name)) return 'hpc';
  if (/realite|\bvr\b|\bar\b|\bxr\b/.test(name)) return 'xr';
  if (/securi|cyber/.test(name)) return 'security';
  if (/\bweb\b/.test(name)) return 'web';
  if (/open source|libre/.test(name)) return 'opensource';
  if (/c\/c\+\+|\bcpp\b/.test(name)) return 'cpp';
  if (/systeme|noyau|linux/.test(name)) return 'systems';
  if (/metier|emploi|carriere/.test(name)) return 'career';
  if (/regulation|\bloi\b|juridique|droit/.test(name)) return 'law';
  if (/decouverte/.test(name)) return 'discovery';
  return 'tech';
}

// A detailed subject has no rubric: guessed from its words when the AI
// can't (the title counts three times its text).
const KEYWORDS: [DigestTopic, RegExp][] = [
  ['security', /faille|pirat|vol(e|ent)\b|secrets?\b|certificat|\bcve\b|attaqu|securite|mot de passe|malveillant/g],
  ['embedded', /microcontroleur|esp32|stm32|firmware|embarqu|robot|\brtos\b/g],
  ['gamedev', /godot|unity|unreal|jeu video|moteur de jeu|\bjeu\b/g],
  ['ai', /\bia\b|agents?\b|modele de langage|\bllm\b|deepmind|gemini|\bgpt|claude|mistral/g],
  ['xr', /realite (virtuelle|augmentee)|casque|\bvr\b/g],
  ['hpc', /quantique|qubit|supercalcul/g],
  ['opensource', /licence|open source|mainteneur/g],
  ['systems', /linux|noyau|\brust\b|linker|compilat|systeme d'exploitation/g],
  ['cpp', /\bc\+\+|\bc\/c\+\+/g],
  ['web', /javascript|navigateur|\bweb\b|node\.js|typescript/g],
];

export function guessTopic(title: string, text: string): DigestTopic {
  const head = plain(title);
  const body = plain(text);
  let best: DigestTopic = 'tech';
  let bestScore = 0;
  for (const [topic, pattern] of KEYWORDS) {
    const score = (head.match(pattern)?.length ?? 0) * 3 + (body.match(pattern)?.length ?? 0);
    if (score > bestScore) {
      best = topic;
      bestScore = score;
    }
  }
  return best;
}

