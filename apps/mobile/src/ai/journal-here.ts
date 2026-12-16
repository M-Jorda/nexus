import { Q } from '@nozbe/watermelondb';
import {
  JOURNAL_INTRO,
  JOURNAL_PROMPTS_SCHEMA,
  JOURNAL_SYSTEM,
  JOURNAL_WEEK_SCHEMA,
  journalQuestionsPrompt,
  journalThemeFor,
  parseJournalQuestions,
  parseWeekSummary,
  personalize,
  promptName,
  renderDayContext,
  weekDays,
  weekSummaryPrompt,
  type WeekSummary,
} from '@nexus/types';
import { database } from '../offline/database';
import { getJournalEntry, journalPagesBefore } from '../offline/journal-repo';
import { examenNoteOf } from '../offline/voies-repo';
import type { EventModel } from '../offline/models/EventModel';
import type { TaskModel } from '../offline/models/TaskModel';
import type { WorkoutLogModel } from '../offline/models/WorkoutLogModel';
import type { EnergyRatingModel } from '../offline/models/EnergyRatingModel';
import { myFirstName } from '../lib/user-name';
import { geminiJson } from './gemini-direct';
import { inAppLanguage } from '../i18n/ai-language';
import { localJournalTheme } from '../lib/journal-theme';

// Mel, 2026-10-12 — « hors-ligne du serveur, Gemini peut tout faire »: the
// journal's AI from the phone when the PC is away — tonight's questions and
// the Sunday summary, from the phone's own data, with the very prompts the
// PC uses (@nexus/types journal-ai.ts). What the PC's AI knows of Mel (the
// fiche) is kept here each time it is read, so Gemini knows it too. A
// Sunday summary written here waits on the phone; Claude writes it again
// once the PC answers (DiaryPane).

const alive = Q.where('deleted', Q.notEq(true));
const PROFILE_KEY = 'journal.profile';
const WEEKS_KEY = 'journal.weeks.phone';

// ── The fiche, as last read from the PC ──

export async function rememberProfile(content: string | null): Promise<void> {
  try {
    if (content) await database.localStorage.set(PROFILE_KEY, content);
  } catch {
    // A convenience only: Gemini then asks without it.
  }
}

export async function cachedProfile(): Promise<string | null> {
  try {
    return (await database.localStorage.get<string>(PROFILE_KEY)) ?? null;
  } catch {
    return null;
  }
}

// ── A day, read on the phone ──

const dayStart = (key: string) => new Date(`${key}T00:00:00`).getTime();

export async function localDayContext(date: string): Promise<string> {
  const from = dayStart(date);
  const to = from + 86_400_000;
  const [events, due, doneExtra, workouts, energy, entry, examen] = await Promise.all([
    database.get<EventModel>('events').query(alive, Q.where('date', date)).fetch(),
    database.get<TaskModel>('tasks').query(alive, Q.where('due_date', date)).fetch(),
    database
      .get<TaskModel>('tasks')
      .query(alive, Q.where('done_at', Q.gte(from)), Q.where('done_at', Q.lt(to)), Q.where('due_date', Q.notEq(date)))
      .fetch(),
    database
      .get<WorkoutLogModel>('workout_logs')
      .query(alive, Q.where('date', date), Q.where('ended_at', Q.notEq(null)))
      .fetch(),
    database.get<EnergyRatingModel>('energy_ratings').query(alive, Q.where('date', date)).fetch(),
    getJournalEntry(date),
    examenNoteOf(date),
  ]);
  return renderDayContext({
    events: events.map((event) => ({ title: event.title, startTime: event.startTime })),
    due: due.map((task) => ({ title: task.title, doneAt: task.doneAt, dueTime: task.dueTime, origin: task.origin })),
    doneExtra: doneExtra.map((task) => task.title),
    workouts: workouts.map((workout) => workout.name),
    energy: energy[0] ? { rating: energy[0].rating, forecast: energy[0].forecast ?? null } : null,
    mood: entry?.mood ?? null,
    examen: examen?.content ?? null,
    answers: entry?.answers ?? [],
    content: entry?.content ?? '',
  });
}

// ── Tonight's questions ──

export async function questionsHere(date: string): Promise<{ theme: string; intro: boolean; questions: string[] }> {
  const before = await journalPagesBefore(date);
  const theme = journalThemeFor(date, before);
  const local = localJournalTheme(date, before);
  const intro = before < JOURNAL_INTRO.length;
  const [context, profile, name] = await Promise.all([localDayContext(date), cachedProfile(), myFirstName()]);
  const value = await geminiJson(
    journalQuestionsPrompt({ date, theme, intro, before, who: promptName(name), profile, context }),
    inAppLanguage(personalize(JOURNAL_SYSTEM, name)),
    JOURNAL_PROMPTS_SCHEMA,
    { temperature: 0.7 },
  );
  return { theme: local.title, intro, questions: parseJournalQuestions(value, local.questions) };
}

// ── The Sunday summary ──

type PhoneWeeks = Record<string, WeekSummary>;

export async function phoneWeeks(): Promise<PhoneWeeks> {
  try {
    const raw = await database.localStorage.get<string>(WEEKS_KEY);
    const value: unknown = raw ? JSON.parse(raw) : {};
    return value && typeof value === 'object' ? (value as PhoneWeeks) : {};
  } catch {
    return {};
  }
}

async function savePhoneWeeks(weeks: PhoneWeeks): Promise<void> {
  try {
    await database.localStorage.set(WEEKS_KEY, JSON.stringify(weeks));
  } catch {
    // Lost, it is written again on the next Sunday's open.
  }
}

export async function summaryHere(weekStart: string): Promise<WeekSummary> {
  const days = weekDays(weekStart);
  const contexts = await Promise.all(days.map(localDayContext));
  const [profile, name] = await Promise.all([cachedProfile(), myFirstName()]);
  const value = await geminiJson(
    weekSummaryPrompt({ days, contexts, who: promptName(name), profile }),
    inAppLanguage(personalize(JOURNAL_SYSTEM, name)),
    JOURNAL_WEEK_SCHEMA,
    { temperature: 0.5 },
  );
  const summary = parseWeekSummary(value);
  await savePhoneWeeks({ ...(await phoneWeeks()), [weekStart]: summary });
  return summary;
}

// Once the PC answers: Claude writes again what Gemini wrote here (Mel's
// « oui »), then the phone's copy goes. Failures keep it for next time.
let rewriting = false;

export async function rewritePhoneWeeks(summarize: (weekStart: string) => Promise<unknown>): Promise<number> {
  if (rewriting) return 0;
  rewriting = true;
  try {
    return await rewrite(summarize);
  } finally {
    rewriting = false;
  }
}

async function rewrite(summarize: (weekStart: string) => Promise<unknown>): Promise<number> {
  const weeks = await phoneWeeks();
  let done = 0;
  for (const weekStart of Object.keys(weeks)) {
    try {
      await summarize(weekStart);
      delete weeks[weekStart];
      done += 1;
    } catch {
      break;
    }
  }
  if (done > 0) await savePhoneWeeks(weeks);
  return done;
}
