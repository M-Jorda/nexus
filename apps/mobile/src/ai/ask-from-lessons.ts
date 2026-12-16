import type { AskNexusAnswer, LessonLang, TechLesson } from '@nexus/types';
import { lessonStore } from '../lib/lesson-store';
import { normalizeLesson } from '../lib/lesson-shape';
import { geminiJson, GeminiDirectError } from './gemini-direct';
import { L } from '../i18n';

// Mel, 2026-10-05 — "Demande à NEXUS" with the PC off: the code isn't on the
// phone, the lessons are. The few saved lessons closest to the question
// (plain word matching) go to Gemini, which answers from them and says
// plainly what they don't cover; the sources are the lessons' titles.

const MAX_LESSONS = 3;
const BODY_CHARS = 3_000;

const ANSWER_SCHEMA = {
  type: 'OBJECT',
  properties: { answer: { type: 'STRING' }, sources: { type: 'ARRAY', items: { type: 'STRING' } } },
  required: ['answer', 'sources'],
};

const fold = (text: string) => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function words(question: string): string[] {
  return [
    ...new Set(
      fold(question)
        .split(/[^a-z0-9]+/)
        .filter((word) => word.length >= 4),
    ),
  ];
}

function haystack(lesson: TechLesson): string {
  return fold(
    [
      lesson.conceptTitle,
      lesson.en.title,
      lesson.fr.title,
      lesson.en.summary ?? '',
      lesson.fr.summary ?? '',
      lesson.en.body,
      lesson.fr.body,
    ].join(' '),
  );
}

async function savedLessons(): Promise<TechLesson[]> {
  const ids = [...(await lessonStore.savedIds())];
  const lessons = await Promise.all(ids.map((id) => lessonStore.readLesson(id).catch(() => null)));
  return lessons.filter((lesson): lesson is TechLesson => lesson !== null).map(normalizeLesson);
}

export async function askFromLessons(question: string, lang: LessonLang): Promise<AskNexusAnswer> {
  const lessons = await savedLessons();
  const terms = words(question);
  const ranked = lessons
    .map((lesson) => {
      const text = haystack(lesson);
      return { lesson, score: terms.reduce((sum, term) => sum + (text.split(term).length - 1), 0) };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_LESSONS)
    .map((entry) => entry.lesson);
  const context = ranked
    .map((lesson) => {
      const code = lesson.code
        ? `\nCode (${lesson.code.file ?? 'example'}):\n${lesson.code.steps.map((step) => step.code).join('\n')}`
        : '';
      return `--- Lesson: ${lesson.en.title} (${lesson.conceptTitle}) ---\n${lesson.en.summary ?? ''}\n${lesson.en.body.slice(0, BODY_CHARS)}${code}`;
    })
    .join('\n\n');
  const reply = (await geminiJson(
    `Question: ${question}

${context || '(no saved lesson matches this question)'}

The student's PC (with the NEXUS code) is off: answer from the lessons above only, in ${lang === 'fr' ? 'French' : 'English'}, for a computer-science student who built NEXUS. Explain precisely, quote names in \`backticks\`, and say plainly what these lessons don't show rather than guessing — the full answer may need the code. sources: the titles of the lessons you actually used.`,
    'You are the lead engineer of NEXUS answering from the lessons you wrote about it.',
    ANSWER_SCHEMA,
  )) as Partial<AskNexusAnswer> | null;
  if (!reply || typeof reply.answer !== 'string' || !reply.answer.trim()) {
    throw new GeminiDirectError('bad_response', L().savoir.more.noAnswer);
  }
  const titles = new Set(ranked.map((lesson) => lesson.en.title));
  return {
    answer: reply.answer,
    sources: (Array.isArray(reply.sources) ? reply.sources : []).filter((title) => titles.has(title)),
  };
}
