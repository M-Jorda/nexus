import { Q } from '@nozbe/watermelondb';
import { database } from '../offline/database';
import type { ExamenLogModel } from '../offline/models/ExamenLogModel';
import { addDaysKey } from '../lib/week';
import { L } from '../i18n';

// Mel, 2026-10-06 — the evening examen. Mel, 2026-11-14 — « la manière
// dont les questions sont posées… qu'as-tu ressenti lors de ta séance, pour
// l'anniversaire de quelqu'un… c'est nul »: no more questions drawn from the
// day's events, nor dictated answers to four questions. One light question
// an evening, optional, answered in one tap (src/i18n/*/cap.ts, examen.light);
// the same all evening (drawn from the date), « ↻ Une autre » for the next.

export interface ExamenQuestion {
  // null: no section title.
  reserve: string | null;
  question: string;
}

export interface LightQuestion {
  question: string;
  choices: string[];
}

export function lightQuestion(date: string, offset = 0): LightQuestion {
  const pool = L().cap.examen.light;
  let hash = 0;
  for (const char of date) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return pool[(Math.abs(hash) + offset) % pool.length]!;
}

// The evenings in a row with an examen, up to today (today's own counted
// once done; a missing today doesn't break yesterday's streak yet).
export async function examenStreak(today: string): Promise<number> {
  const logs = await database
    .get<ExamenLogModel>('examen_logs')
    .query(Q.where('deleted', Q.notEq(true)))
    .fetch();
  const days = new Set(logs.map((log) => log.date));
  let day = days.has(today) ? today : addDaysKey(today, -1);
  let streak = 0;
  while (days.has(day)) {
    streak += 1;
    day = addDaysKey(day, -1);
  }
  return streak;
}
