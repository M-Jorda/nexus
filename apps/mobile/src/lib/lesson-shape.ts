import type { TechEveningQuestion, TechLesson, TechLessonCode, TechLessonText } from '@nexus/types';

// Mel, 2026-10-05 — a lesson as the screens can always draw it, whatever the
// copy (from the PC, or saved on the phone by an older version): a missing
// text, question or term becomes empty rather than crashing the app.

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

function lessonText(value: unknown, fallback?: TechLessonText): TechLessonText {
  const raw = (value ?? {}) as Partial<TechLessonText>;
  const title = text(raw.title) || fallback?.title || '';
  const body = text(raw.body) || fallback?.body || '';
  const summary = text(raw.summary) || undefined;
  return { title, body, ...(summary ? { summary } : {}) };
}

function eveningQuestion(value: unknown): TechEveningQuestion | null {
  const raw = (value ?? {}) as Partial<TechEveningQuestion>;
  const side = (part: unknown) => {
    const p = (part ?? {}) as { question?: unknown; choices?: unknown };
    return {
      question: text(p.question),
      choices: Array.isArray(p.choices) ? p.choices.map(text) : [],
    };
  };
  const en = side(raw.en);
  if (!raw.id || !en.question || en.choices.length < 2) return null;
  const fr = side(raw.fr);
  const answerIndex = typeof raw.answerIndex === 'number' ? raw.answerIndex : 0;
  return {
    id: String(raw.id),
    answerIndex: answerIndex >= 0 && answerIndex < en.choices.length ? answerIndex : 0,
    en,
    fr: fr.question && fr.choices.length === en.choices.length ? fr : en,
  };
}

function lessonCode(value: unknown): TechLessonCode | null {
  const raw = value as Partial<TechLessonCode> | null | undefined;
  if (!raw || !Array.isArray(raw.steps)) return null;
  const steps = raw.steps
    .map((step) => ({ code: text(step?.code), en: text(step?.en), fr: text(step?.fr) }))
    .filter((step) => step.code);
  if (steps.length === 0) return null;
  return { file: typeof raw.file === 'string' && raw.file ? raw.file : null, language: text(raw.language), steps };
}

export function normalizeLesson(lesson: TechLesson): TechLesson {
  const en = lessonText(lesson.en);
  return {
    ...lesson,
    conceptTitle: text(lesson.conceptTitle),
    topicTitle: text(lesson.topicTitle),
    date: text(lesson.date),
    level: typeof lesson.level === 'number' ? lesson.level : 1,
    readingMinutes: typeof lesson.readingMinutes === 'number' ? lesson.readingMinutes : 1,
    en,
    fr: lessonText(lesson.fr, en),
    terms: Array.isArray(lesson.terms) ? lesson.terms.filter((term) => term && typeof term.key === 'string') : [],
    evening: Array.isArray(lesson.evening)
      ? lesson.evening.map(eveningQuestion).filter((q): q is TechEveningQuestion => q !== null)
      : [],
    familiarity: lesson.familiarity ?? null,
    eveningScore: lesson.eveningScore ?? null,
    code: lessonCode(lesson.code),
  };
}
