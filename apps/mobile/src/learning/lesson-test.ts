import type { Familiarity, LessonLang, TechLesson } from '@nexus/types';
import { aiJson, type AiAnswer } from '../ai/ai-json';
import { L } from '../i18n';

// Mel, 2026-10-05 — the lesson test: the AI asks a few open questions on the
// lesson, Mel answers in their own words (typed or spoken — a spoken answer
// is judged on its meaning, never on the speech recognition's mistakes);
// "Je ne sais pas" turns the question into a QCM explained afterwards; the
// notion can be explored freely; the verdict (a fixed rule, not the AI's
// mood) moves the concept. The prompts live here only: the PC relays them to
// Claude, or the phone sends them to Gemini when the PC is off.

export const TEST_QUESTIONS = 3;
const BODY_CHARS = 6_000;
const SYSTEM =
  'You are a fair, encouraging senior engineer checking that a computer-science student truly understood a lesson about their own app, NEXUS.';

export type Verdict = 'right' | 'partial' | 'wrong';

export interface TestQuestion {
  question: string;
  // The key points a good answer covers — never shown before answering.
  expected: string;
}

export interface Qcm {
  question: string;
  choices: string[];
  answerIndex: number;
  explanation: string;
}

export interface TestItem extends TestQuestion {
  answer?: string;
  spoken?: boolean;
  verdict?: Verdict;
  feedback?: string;
  qcm?: Qcm;
  qcmPicked?: number;
}

const language = (lang: LessonLang) => (lang === 'fr' ? 'French' : 'English');

function lessonContext(lesson: TechLesson): string {
  const code = lesson.code
    ? `\n\nCode (${lesson.code.file ?? 'example'}):\n${lesson.code.steps.map((step) => `${step.code}\n// ${step.en}`).join('\n')}`
    : '';
  return `Lesson: ${lesson.en.title} — concept: ${lesson.conceptTitle} (level ${lesson.level})
Definition: ${lesson.en.summary ?? ''}

${lesson.en.body.slice(0, BODY_CHARS)}${code}`;
}

const QUESTIONS_SCHEMA = {
  type: 'OBJECT',
  properties: {
    questions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { question: { type: 'STRING' }, expected: { type: 'STRING' } },
        required: ['question', 'expected'],
      },
    },
  },
  required: ['questions'],
};

export async function testQuestions(lesson: TechLesson, lang: LessonLang): Promise<AiAnswer<TestQuestion[]>> {
  const { value, by } = await aiJson(
    `${lessonContext(lesson)}

Write ${TEST_QUESTIONS} short open questions, in ${language(lang)}, that check the student understood this lesson rather than memorised it: one on the idea itself, one on how it works or why it is done this way, one applying it (in NEXUS or a concrete situation). One idea per question (never two questions joined by « and why »), at most 25 words, answerable aloud in a few sentences. expected: the key points a good answer covers (2–4, in ${language(lang)}).`,
    SYSTEM,
    QUESTIONS_SCHEMA,
  );
  const questions = ((value as { questions?: unknown } | null)?.questions ?? []) as Array<Partial<TestQuestion>>;
  const usable = questions
    .filter((item) => typeof item.question === 'string' && item.question.trim() && typeof item.expected === 'string')
    .slice(0, TEST_QUESTIONS)
    .map((item) => ({ question: item.question!.trim(), expected: item.expected! }));
  if (usable.length === 0) throw new Error(L().savoir.test.noQuestions);
  return { value: usable, by };
}

const GRADE_SCHEMA = {
  type: 'OBJECT',
  properties: { verdict: { type: 'STRING', enum: ['right', 'partial', 'wrong'] }, feedback: { type: 'STRING' } },
  required: ['verdict', 'feedback'],
};

export async function gradeAnswer(
  lesson: TechLesson,
  item: TestQuestion,
  answer: string,
  spoken: boolean,
  lang: LessonLang,
): Promise<AiAnswer<{ verdict: Verdict; feedback: string }>> {
  const { value, by } = await aiJson(
    `${lessonContext(lesson)}

Question: ${item.question}
Key points expected: ${item.expected}
Student's answer${spoken ? ' (spoken, transcribed by the phone’s speech recognition)' : ''}: ${answer}

Judge the meaning only: right when the key understanding is there in the student's own words, partial when part of it is, wrong otherwise.${
      spoken
        ? ' The answer was spoken: ignore spelling, homophones, mangled or misheard technical words (e.g. "prisme" for "Prisma", "fast if eye" for "Fastify"), missing punctuation and repetitions — never count them against the student; read what was meant.'
        : ''
    } feedback, in ${language(lang)}, 1–3 sentences: what was right, what was missing, and the complete answer when it isn't right. Encouraging, precise.`,
    SYSTEM,
    GRADE_SCHEMA,
  );
  const grade = value as { verdict?: unknown; feedback?: unknown } | null;
  const verdict: Verdict =
    grade?.verdict === 'right' || grade?.verdict === 'partial' || grade?.verdict === 'wrong'
      ? grade.verdict
      : 'partial';
  return { value: { verdict, feedback: typeof grade?.feedback === 'string' ? grade.feedback : '' }, by };
}

const QCM_SCHEMA = {
  type: 'OBJECT',
  properties: {
    question: { type: 'STRING' },
    choices: { type: 'ARRAY', items: { type: 'STRING' } },
    answerIndex: { type: 'INTEGER' },
    explanation: { type: 'STRING' },
  },
  required: ['question', 'choices', 'answerIndex', 'explanation'],
};

export async function qcmFor(lesson: TechLesson, item: TestQuestion, lang: LessonLang): Promise<AiAnswer<Qcm>> {
  const { value, by } = await aiJson(
    `${lessonContext(lesson)}

The student didn't know how to answer: "${item.question}" (key points: ${item.expected}).
Turn it into one multiple-choice question in ${language(lang)} that leads to those key points: 4 plausible choices, only one right (answerIndex 0–3). explanation: 2–4 sentences teaching the answer, shown after the student picks.`,
    SYSTEM,
    QCM_SCHEMA,
  );
  const qcm = value as Partial<Qcm> | null;
  const choices = Array.isArray(qcm?.choices) ? qcm.choices.filter((choice) => typeof choice === 'string') : [];
  if (!qcm || typeof qcm.question !== 'string' || choices.length < 2) throw new Error(L().savoir.test.noQcm);
  const answerIndex = typeof qcm.answerIndex === 'number' && qcm.answerIndex < choices.length ? qcm.answerIndex : 0;
  return {
    value: { question: qcm.question, choices, answerIndex, explanation: String(qcm.explanation ?? '') },
    by,
  };
}

const EXPLORE_SCHEMA = { type: 'OBJECT', properties: { answer: { type: 'STRING' } }, required: ['answer'] };

export interface Exchange {
  question: string;
  answer: string;
}

// Free questions on the notion, the conversation so far included.
export async function explore(
  lesson: TechLesson,
  history: Exchange[],
  question: string,
  lang: LessonLang,
): Promise<AiAnswer<string>> {
  const { value, by } = await aiJson(
    `${lessonContext(lesson)}
${history.map((turn) => `\nStudent: ${turn.question}\nYou: ${turn.answer}`).join('')}

Student: ${question}

Answer in ${language(lang)} only what was asked, in 2 to 4 sentences — a one-line example only if the question needs it; \`backticks\` for code and names. No question back, no recap, no other topic: the student asks for more when needed. Say so in one sentence when it goes beyond the lesson.`,
    SYSTEM,
    EXPLORE_SCHEMA,
  );
  const answer = (value as { answer?: unknown } | null)?.answer;
  if (typeof answer !== 'string' || !answer.trim()) throw new Error(L().savoir.test.noReply);
  return { value: answer, by };
}

// The score: right 1, partial ½, wrong 0; a QCM got right after "je ne sais
// pas" ½.
export function itemScore(item: TestItem): number {
  if (item.qcm) return item.qcmPicked === item.qcm.answerIndex ? 0.5 : 0;
  return item.verdict === 'right' ? 1 : item.verdict === 'partial' ? 0.5 : 0;
}

// The test decides: 80 % and more acquired, 40 % and more "a little", else
// "not at all" (when the concept comes back, as with the evening tag).
export function testVerdict(items: TestItem[]): { familiarity: Familiarity; ratio: number } {
  const ratio = items.length ? items.reduce((sum, item) => sum + itemScore(item), 0) / items.length : 0;
  return { familiarity: ratio >= 0.8 ? 'known' : ratio >= 0.4 ? 'some' : 'new', ratio };
}
