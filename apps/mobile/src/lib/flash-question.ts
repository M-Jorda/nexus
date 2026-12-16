import type { TechEveningQuestion, TechLessonSummary } from '@nexus/types';
import { lessonStore, type FlashPlan } from './lesson-store';
import { normalizeLesson } from './lesson-shape';

// Mel, 2026-10-05 — the flash question of the day: one evening question of a
// lesson already finished, asked again at 13:00 (notification and Accueil),
// answered in one tap. Chosen on the phone from the lessons it keeps (offline
// too), the concepts tagged "a little" / "not at all" first; once chosen for
// a day it stays, so the notification, the card and the screen agree.

export interface FlashQuestion {
  date: string;
  lessonId: string;
  lessonTitle: string;
  conceptTitle: string;
  question: TechEveningQuestion;
  picked: number | null;
}

const KEEP_DAYS = 7;

// The same day always gives the same pick (a stable, spread-out number).
function seedOf(date: string): number {
  let hash = 0;
  for (const char of date) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash;
}

async function resolve(date: string, plan: FlashPlan): Promise<FlashQuestion | null> {
  const saved = await lessonStore.readLesson(plan.lessonId).catch(() => null);
  if (!saved) return null;
  const lesson = normalizeLesson(saved);
  const question = lesson.evening.find((item) => item.id === plan.questionId);
  if (!question) return null;
  return {
    date,
    lessonId: lesson.id,
    lessonTitle: lesson.en.title,
    conceptTitle: lesson.conceptTitle,
    question,
    picked: plan.picked,
  };
}

// A lesson finished before `date`, with at least one question on the phone.
async function choose(date: string, lessons: TechLessonSummary[]): Promise<FlashPlan | null> {
  const finished = lessons.filter((lesson) => lesson.familiarity !== null && lesson.date < date);
  const shaky = finished.filter((lesson) => lesson.familiarity !== 'known');
  const pool = shaky.length > 0 ? shaky : finished;
  const seed = seedOf(date);
  for (let offset = 0; offset < pool.length; offset += 1) {
    const summary = pool[(seed + offset) % pool.length]!;
    const saved = await lessonStore.readLesson(summary.id).catch(() => null);
    if (!saved) continue;
    const questions = normalizeLesson(saved).evening;
    if (questions.length === 0) continue;
    return { lessonId: summary.id, questionId: questions[seed % questions.length]!.id, picked: null };
  }
  return null;
}

// The flash question of each day asked (chosen and kept the first time).
export async function flashQuestions(dates: string[]): Promise<Array<FlashQuestion | null>> {
  const plans = (await lessonStore.readFlash().catch(() => null)) ?? {};
  const lessons = (await lessonStore.readLessons().catch(() => null)) ?? [];
  let changed = false;
  const result: Array<FlashQuestion | null> = [];
  for (const date of dates) {
    let plan: FlashPlan | null = plans[date] ?? null;
    let found = plan ? await resolve(date, plan) : null;
    if (!found) {
      plan = await choose(date, lessons);
      if (plan) {
        plans[date] = plan;
        changed = true;
        found = await resolve(date, plan);
      }
    }
    result.push(found);
  }
  if (changed) {
    // The latest days only (today's and tomorrow's among them).
    const kept = Object.fromEntries(
      Object.entries(plans)
        .sort(([a], [b]) => b.localeCompare(a))
        .slice(0, KEEP_DAYS),
    );
    await lessonStore.saveFlash(kept).catch(() => undefined);
  }
  return result;
}

export async function answerFlash(date: string, picked: number): Promise<void> {
  const plans = (await lessonStore.readFlash().catch(() => null)) ?? {};
  const plan = plans[date];
  if (!plan || plan.picked !== null) return;
  await lessonStore.saveFlash({ ...plans, [date]: { ...plan, picked } });
}

export interface FlashReminder {
  date: string;
  question: string;
}

// Today's and tomorrow's, not answered yet, for the 13:00 notifications.
export async function flashReminders(now = new Date()): Promise<FlashReminder[]> {
  const key = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const dates = [key(now), key(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))];
  return (await flashQuestions(dates))
    .filter((flash): flash is FlashQuestion => flash !== null && flash.picked === null)
    .map((flash) => ({ date: flash.date, question: flash.question.en.question }));
}
