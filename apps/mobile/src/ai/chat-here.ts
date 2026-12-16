import { Q } from '@nozbe/watermelondb';
import { CHAT_SYSTEM, personalize, type ChatQuery, type ChatSource } from '@nexus/types';
import { database } from '../offline/database';
import { newId } from '../offline/id';
import type { NoteModel } from '../offline/models/NoteModel';
import type { DreamModel } from '../offline/models/DreamModel';
import { myFirstName } from '../lib/user-name';
import { geminiJson } from './gemini-direct';
import { holdsWord, searchWords } from '../lib/search-words';
import { L } from '../i18n';
import { answerIn } from '../i18n/ai-language';

// Mel, 2026-10-12 — « hors-ligne du serveur, Gemini peut tout faire »: the
// chat away from the PC. The PC's search reads meanings (embeddings), the
// phone reads words: the notes and dreams holding the most of the
// question's words go to Gemini, with the PC's own instructions
// (@nexus/types chat-ai.ts). Asked here, kept here (the last ones).

const alive = Q.where('deleted', Q.notEq(true));
const HISTORY_KEY = 'chat.phone';
const HISTORY_MAX = 30;
const EXCERPTS = 8;
const EXCERPT_CHARS = 1500;
// Words that say nothing about what to look for.
const STOP = new Set(
  'avec cette celle ceux dans depuis elle elles est-ce leur leurs mais moins notre nous pour quand quel quelle quelles quels quoi sans sont tout tous toute toutes vous votre était être avoir fait faire mes mon ma tes ton ta ses son sa que qui quoi comment combien pourquoi est'.split(
    ' ',
  ),
);

const fold = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '');

// Mel, 2026-10-21: 3-letter words too (NIE, RIB…), see lib/search-words.ts.
export function questionWords(question: string): string[] {
  return searchWords(question, STOP);
}

interface Candidate {
  source: Omit<ChatSource, 'score'>;
  text: string;
  date: string;
  hits: number;
}

async function candidates(question: string): Promise<Candidate[]> {
  const words = questionWords(question);
  if (words.length === 0) return [];
  const [notes, dreams] = await Promise.all([
    database.get<NoteModel>('notes').query(alive).fetch(),
    database.get<DreamModel>('dreams').query(alive).fetch(),
  ]);
  const scored: Candidate[] = [];
  const consider = (source: Candidate['source'], text: string, at: Date) => {
    const folded = fold(text);
    const hits = words.filter((word) => holdsWord(folded, word)).length;
    if (hits > 0) scored.push({ source, text, date: at.toISOString().slice(0, 10), hits });
  };
  for (const note of notes) {
    if (note.content.trim()) {
      consider({ id: note.id, type: 'note', label: note.content.trim().slice(0, 60) }, note.content, note.createdAt);
    }
  }
  for (const dream of dreams) {
    const text = [dream.title, dream.narrative].filter(Boolean).join(' — ');
    consider({ id: dream.id, type: 'dream', label: dream.title || text.slice(0, 60) }, text, dream.createdAt);
  }
  return scored.sort((a, b) => b.hits - a.hits || b.date.localeCompare(a.date)).slice(0, EXCERPTS);
}

const ANSWER_SCHEMA = { type: 'OBJECT', properties: { answer: { type: 'STRING' } }, required: ['answer'] };

export async function askHere(question: string): Promise<ChatQuery> {
  const found = await candidates(question);
  const excerpts = found
    .map((candidate, index) => `[${index + 1}] (${candidate.date}) ${candidate.text.trim().slice(0, EXCERPT_CHARS)}`)
    .join('\n\n');
  const prompt = `Question : ${question}

Extraits de ses notes :
${excerpts || 'aucun extrait trouvé'}

Données santé : non disponibles sur le téléphone pour cette réponse.
${answerIn()}`;
  const value = await geminiJson(prompt, personalize(CHAT_SYSTEM, await myFirstName()), ANSWER_SCHEMA, {
    temperature: 0.4,
  });
  const raw = (value as { answer?: unknown } | null)?.answer;
  const answer = typeof raw === 'string' && raw.trim() ? raw.trim() : L().notes.chat.noAnswer;
  // Only what the answer cites ([2]), in its order of appearance.
  const cited = [...answer.matchAll(/\[(\d+)\]/g)].map((match) => Number(match[1]) - 1);
  const sources: ChatSource[] = [...new Set(cited)]
    .filter((index) => found[index])
    .map((index) => ({ ...found[index]!.source, score: found[index]!.hits }));
  const now = new Date().toISOString();
  const query: ChatQuery = {
    id: newId(),
    question,
    answer,
    sources,
    status: 'completed',
    error: null,
    createdAt: now,
    updatedAt: now,
  };
  await saveHistory([query, ...(await phoneChatHistory())].slice(0, HISTORY_MAX));
  return query;
}

export async function phoneChatHistory(): Promise<ChatQuery[]> {
  try {
    const raw = await database.localStorage.get<string>(HISTORY_KEY);
    const value: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(value) ? (value as ChatQuery[]) : [];
  } catch {
    return [];
  }
}

async function saveHistory(history: ChatQuery[]): Promise<void> {
  try {
    await database.localStorage.set(HISTORY_KEY, JSON.stringify(history));
  } catch {
    // A convenience only.
  }
}
