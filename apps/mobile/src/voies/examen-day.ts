import { Q } from '@nozbe/watermelondb';
import { aiJson } from '../ai/ai-json';
import { database } from '../offline/database';
import type { ExamenLogModel } from '../offline/models/ExamenLogModel';
import { getNote } from '../offline/notes-repo';
import { addDaysKey } from '../lib/week';
import { localDayKey } from '../lib/void-day';
import type { ExamenQuestion } from './examen-questions';
import { L } from '../i18n';
import { answerIn } from '../i18n/ai-language';

// Mel, 2026-11-03 — « les audios du soir… je ne trouve pas ça très
// intéressant ». Mel, 2026-11-14 — the evening is now 30 seconds of taps
// (app/examen.tsx: the day shown, the plan ticked, one light question) and
// the plan is made in the morning (app/plan.tsx). What stays here: what the
// evenings give (C).

// What the dictation shows when something is missing from the day.
export function tonightQuestions(_today: string): ExamenQuestion[] {
  return [{ reserve: null, question: L().cap.examen.missingPrompt }];
}

// ── C: what the evenings give ───────────────────────────────────────────

const RECALL_KEY = 'examen.recall';

export interface ExamenRecall {
  date: string;
  noteId: string;
  text: string;
}

// One sentence for tomorrow morning (« Hier soir, tu as dit… »).
export async function keepRecall(date: string, noteId: string, note: string): Promise<void> {
  if (!note.trim()) return;
  try {
    const { value } = await aiJson(
      `L'examen du soir de Mel :\n${note.slice(0, 6000)}\n\nRésume en UNE phrase (25 mots au plus), à relire demain matin : ce qui comptait aujourd'hui. Tutoiement, commence par « Tu » (ou son équivalent dans la langue demandée).
${answerIn()}`,
      'Tu aides Mel à se souvenir de ses intentions dans son application NEXUS.',
      { type: 'OBJECT', properties: { sentence: { type: 'STRING' } }, required: ['sentence'] },
    );
    const sentence = (value as { sentence?: unknown } | null)?.sentence;
    if (typeof sentence === 'string' && sentence.trim()) {
      await database.localStorage.set(RECALL_KEY, JSON.stringify({ date, noteId, text: sentence.trim() }));
    }
  } catch {
    // No recall tomorrow.
  }
}

// Shown the morning after (05:00–14:00), on the Accueil.
export async function morningRecall(now = new Date()): Promise<ExamenRecall | null> {
  if (now.getHours() < 5 || now.getHours() >= 14) return null;
  try {
    const raw = await database.localStorage.get<string>(RECALL_KEY);
    const recall = raw ? (JSON.parse(raw as string) as ExamenRecall) : null;
    return recall && recall.date === addDaysKey(localDayKey(now), -1) ? recall : null;
  } catch {
    return null;
  }
}

async function examenNotes(from: string, to: string): Promise<Array<{ date: string; noteId: string; text: string }>> {
  const logs = await database
    .get<ExamenLogModel>('examen_logs')
    .query(Q.where('deleted', Q.notEq(true)), Q.where('date', Q.gte(from)), Q.where('date', Q.lte(to)))
    .fetch();
  const notes = await Promise.all(
    logs.map(async (log) => ({ date: log.date, noteId: log.noteId, text: (await getNote(log.noteId))?.content ?? '' })),
  );
  return notes.filter((note) => note.text.trim()).sort((a, b) => a.date.localeCompare(b.date));
}

// Sunday: the week in five sentences, from its evenings.
export async function weekInFive(today: string): Promise<string | null> {
  if (new Date(`${today}T12:00:00`).getDay() !== 0) return null;
  const notes = await examenNotes(addDaysKey(today, -6), today).catch(() => []);
  if (notes.length < 2) return null;
  try {
    const { value } = await aiJson(
      `Les examens du soir de Mel cette semaine :\n${notes.map((note) => `${note.date} : ${note.text.slice(0, 1500)}`).join('\n\n')}\n\nRaconte sa semaine en 5 phrases courtes : ce qui a avancé, un moment marquant, ce qui a pesé, ce qui revient d'un soir à l'autre, et un encouragement précis. Tutoiement.
${answerIn()}`,
      'Tu écris le résumé de la semaine de Mel dans son application NEXUS : concret, chaleureux, sans flatterie.',
      { type: 'OBJECT', properties: { text: { type: 'STRING' } }, required: ['text'] },
    );
    const text = (value as { text?: unknown } | null)?.text;
    return typeof text === 'string' && text.trim() ? text.trim() : null;
  } catch {
    return null;
  }
}

// « Il y a un mois… »: the evening nearest to 30 days ago (within 3 days).
export async function monthAgo(today: string): Promise<{ date: string; noteId: string; text: string } | null> {
  const target = addDaysKey(today, -30);
  const notes = await examenNotes(addDaysKey(target, -3), addDaysKey(target, 3)).catch(() => []);
  const gap = (date: string) => Math.abs(Date.parse(`${date}T12:00:00`) - Date.parse(`${target}T12:00:00`));
  return notes.sort((a, b) => gap(a.date) - gap(b.date))[0] ?? null;
}
