import { readFile } from 'node:fs/promises'
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import type { PrismaClient } from '@prisma/client'
import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import type {
  Familiarity,
  TechEveningQuestion,
  ConceptStage,
  LearningToday,
  LessonLang,
  TechLesson,
  TechLessonCode,
  TechLessonSummary,
  TechQuiz,
  TechQuizAnswer,
  TechQuizQuestion,
  TechQuizResult,
  TechTermEntry,
} from '@nexus/types'
import { conceptById, type TechConcept } from '../data/tech-curriculum.js'
import { type LearningConcept, loadConcepts, NEXUS, nexusMastery, UNLOCK_SHARE } from './tech-topics-service.js'
import { parseEnv } from '../config/env.js'
import { NexusError } from '../lib/nexus-error.js'
import { addDays, dayDate, dayKey, firstUserId, mondayOf, parisDate, parisTime } from '../lib/day-keys.js'
import { generateJson } from './ai/llm-chat-service.js'
import { nexusToday } from '../lib/nexus-today.js'

// Mel, 2026-09-28 — the evening tech lesson: NEXUS itself, explained one
// concept a day from a real problem of its code, in English (French on
// demand), at least a five-minute read; the Sunday quiz on the week's
// lessons; spaced repetition — a concept passed comes back ~2.5 months later,
// passed again it's acquired and comes back in about a year.

const VALIDATED_BACK_IN_DAYS = 75
const ACQUIRED_BACK_IN_DAYS = 365
// Mel, 2026-09-30 — the evening tag: known is acquired (and a new concept
// follows at once); a little comes back in a week, not at all in 3 days.
const SOME_BACK_IN_DAYS = 7
const NEW_BACK_IN_DAYS = 3
// Mel, 2026-10-10 — « les textes version longue seront plus courts ».
const MIN_WORDS = 250
const WORDS_PER_MINUTE = 200
const MAX_LEVEL = 5
const RECENT_DAYS = 7
// Mel, 2026-10-02 — two lessons a day (one tagged known is replaced, it
// doesn't count).
export const LESSONS_PER_DAY = 2
const EXCERPT_CHARS = 6_000
const LESSON_TIMEOUT_MS = 120_000
// Mel, 2026-10-05 — Claude Opus writes the lessons (Gemini stands in): a
// long answer, given time.
const CLAUDE_LESSON_MS = 600_000
const OPUS = { claude: 'opus' as const, claudeTimeoutMs: CLAUDE_LESSON_MS }
// Mel, 2026-10-05 — from the evening on, the next day's lessons are written
// too: a Gemini failure or a day away from the PC no longer leaves a day
// without its lessons (they're on the phone from the morning).
const AHEAD_FROM = '20:30'
const CODE_MAX_LINES = 30
const CODE_BACKFILL_PER_RUN = 5

// --- Spaced repetition --------------------------------------------------------

// What a quiz answer does to a concept (pure).
export function nextProgress(
  stage: ConceptStage,
  correct: boolean,
  today: string,
): { stage: ConceptStage; nextReviewAt: string | null } {
  if (!correct) return { stage: 'learning', nextReviewAt: null }
  return stage === 'learning'
    ? { stage: 'validated', nextReviewAt: addDays(today, VALIDATED_BACK_IN_DAYS) }
    : { stage: 'acquired', nextReviewAt: addDays(today, ACQUIRED_BACK_IN_DAYS) }
}

// What the evening tag does to a concept (pure).
export function familiarityProgress(
  familiarity: Familiarity,
  today: string,
): { stage: ConceptStage; nextReviewAt: string } {
  if (familiarity === 'known') return { stage: 'acquired', nextReviewAt: addDays(today, ACQUIRED_BACK_IN_DAYS) }
  return {
    stage: 'learning',
    nextReviewAt: addDays(today, familiarity === 'some' ? SOME_BACK_IN_DAYS : NEW_BACK_IN_DAYS),
  }
}

export function readingMinutes(text: string): number {
  return Math.max(1, Math.round(text.split(/\s+/).filter(Boolean).length / WORDS_PER_MINUTE))
}

function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length
}

// --- Choosing tonight's concept ----------------------------------------------

// A review due first, from any topic (taught one level deeper, or at the
// same level for one tagged "a little"/"not at all"); else a new
// concept — this month's topic once unlocked, then what's left of NEXUS,
// then past topics — lowest difficulty first (every level 1 before any
// level 2…), prerequisites met; never one taught in the last week.
export async function pickConcept(
  prisma: PrismaClient,
  userId: string,
  today: string,
): Promise<{ concept: LearningConcept; level: number } | null> {
  const [progress, recent, { concepts, topics }] = await Promise.all([
    prisma.techConceptProgress.findMany({ where: { userId } }),
    prisma.techLesson.findMany({ where: { userId }, select: { conceptId: true, date: true } }),
    loadConcepts(prisma, userId),
  ])
  const recentFrom = addDays(today, -RECENT_DAYS)
  const taughtRecently = new Set(recent.filter((lesson) => dayKey(lesson.date) >= recentFrom).map((lesson) => lesson.conceptId))
  // The last day each concept was taught: a review is due once, not again
  // every day until it is tagged or quizzed.
  const lastTaught = new Map<string, string>()
  for (const lesson of recent) {
    const day = dayKey(lesson.date)
    if ((lastTaught.get(lesson.conceptId) ?? '') < day) lastTaught.set(lesson.conceptId, day)
  }
  const byId = new Map(progress.map((row) => [row.conceptId, row]))
  const conceptOf = new Map(concepts.map((concept) => [concept.id, concept]))

  const due = progress
    .filter(
      (row) =>
        row.nextReviewAt !== null &&
        dayKey(row.nextReviewAt) <= today &&
        (lastTaught.get(row.conceptId) ?? '') < dayKey(row.nextReviewAt) &&
        conceptOf.has(row.conceptId),
    )
    .sort((a, b) => a.nextReviewAt!.getTime() - b.nextReviewAt!.getTime())[0]
  if (due) {
    const level = due.stage === 'learning' ? due.level : Math.min(MAX_LEVEL, due.level + 1)
    return { concept: conceptOf.get(due.conceptId)!, level }
  }

  const month = today.slice(0, 7)
  const current = nexusMastery(progress) >= UNLOCK_SHARE ? topics.find((topic) => topic.month === month) : undefined
  const order = [...(current ? [current.id] : []), NEXUS, ...topics.filter((topic) => topic !== current).map((t) => t.id)]
  for (const topicId of order) {
    const next = concepts
      .map((concept, index) => ({ concept, index }))
      .filter(
        ({ concept }) =>
          concept.topicId === topicId &&
          !byId.has(concept.id) &&
          !taughtRecently.has(concept.id) &&
          concept.requires.every((id) => byId.has(id)),
      )
      .sort((a, b) => a.concept.level - b.concept.level || a.index - b.index)[0]?.concept
    if (next) return { concept: next, level: next.level }
  }
  return null
}

// --- Grounding in the code ----------------------------------------------------

export function repoDir(): string {
  return parseEnv().NEXUS_REPO_DIR ?? path.resolve(process.cwd(), '../..')
}

// "path#Heading" → the passage around the heading (a long decision record),
// else the file's start; trimmed either way.
export function excerptOf(text: string, anchor: string | null): string {
  if (anchor) {
    const at = text.toLowerCase().indexOf(anchor.toLowerCase())
    if (at >= 0) {
      const start = Math.max(0, at - 300)
      const slice = text.slice(start, start + EXCERPT_CHARS)
      return `${start > 0 ? '[…]\n' : ''}${slice}${start + EXCERPT_CHARS < text.length ? '\n[…]' : ''}`
    }
  }
  return text.length > EXCERPT_CHARS ? `${text.slice(0, EXCERPT_CHARS)}\n[…]` : text
}

// The concept's files, trimmed; a missing one is skipped (the lesson is then
// grounded in the rest, or in the concept's hook alone).
export async function codeExcerpts(concept: Pick<TechConcept, 'files'>, root = repoDir()): Promise<string> {
  const parts: string[] = []
  for (const spec of concept.files.slice(0, 3)) {
    const hash = spec.indexOf('#')
    const file = hash >= 0 ? spec.slice(0, hash) : spec
    const anchor = hash >= 0 ? spec.slice(hash + 1) : null
    const full = path.resolve(root, file)
    if (!full.startsWith(path.resolve(root) + path.sep)) continue
    try {
      parts.push(`--- ${file} ---\n${excerptOf(await readFile(full, 'utf-8'), anchor)}`)
    } catch {
      // Not readable here (not mounted): taught from the hook.
    }
  }
  return parts.join('\n\n')
}

// One file's part of codeExcerpts()'s text, or '' when it isn't there.
function excerptSection(excerpts: string, file: string): string {
  const header = `--- ${file} ---\n`
  const at = excerpts.indexOf(header)
  if (at < 0) return ''
  const start = at + header.length
  const end = excerpts.indexOf('\n\n--- ', start)
  return excerpts.slice(start, end < 0 ? undefined : end)
}

// The steps' code without the indentation they all share (narrow screen).
function dedentSteps<T extends { code: string }>(steps: T[]): T[] {
  const lines = steps.flatMap((step) => step.code.split('\n')).filter((line) => line.trim())
  const indent = Math.min(...lines.map((line) => /^ */.exec(line)![0].length))
  return steps.map((step) => ({
    ...step,
    code: step.code
      .split('\n')
      .map((line) => line.slice(Math.min(indent, /^ */.exec(line)![0].length)).replace(/\s+$/, ''))
      .join('\n')
      .replace(/^\n+|\n+$/g, ''),
  }))
}

// Mel, 2026-10-05 — the code card as Gemini wrote it, checked: its file is
// kept only when every line really is in that file's excerpt; otherwise it
// reads as an example, never as NEXUS code. Unusable, there's no card.
export function checkedCode(raw: unknown, excerpts: string): TechLessonCode | null {
  const parsed = codeSchema.safeParse(raw)
  if (!parsed.success) return null
  const { file, language } = parsed.data
  const steps = parsed.data.steps.map((step) => ({ ...step, code: step.code.replace(/\t/g, '  ') }))
  const lines = steps.flatMap((step) => step.code.split('\n')).map((line) => line.trim()).filter(Boolean)
  if (lines.length === 0 || lines.length > CODE_MAX_LINES) return null
  const section = file ? excerptSection(excerpts, file) : ''
  const source = new Set(section.split('\n').map((line) => line.trim()))
  const real = section !== '' && lines.every((line) => source.has(line))
  return { file: real ? file : null, language, steps: dedentSteps(steps) }
}

// What the prompt asks for the code card: real lines when there are some.
function codeInstructions(excerpts: string): string {
  const source = excerpts
    ? 'from 6 to 25 consecutive lines copied exactly from the NEXUS code above — never invented, never edited, never shortened with "..." — the lines that best show the idea; file: the path written after "---" above them'
    : 'a short example (6 to 20 lines) written for this lesson, in the language that fits best; file: an empty string'
  return `code: ${source}; language: its language (e.g. "TypeScript"); steps: those lines in order, cut into 3 to 8 chunks of 1 to 5 lines, each with en and fr — what these lines do, explained for a reader who has never seen this language (every keyword, symbol and call that matters), and how they serve the concept. Plain text, no term marks.`
}

// --- Writing the lesson ---------------------------------------------------------

const MENTOR = `You are a senior software engineer mentoring a computer-science student who knows the basics of programming (variables, functions, HTTP, SQL at a basic level) but not yet the craft of building real systems. You teach through NEXUS, the student's own personal app (what it is today is given under NEXUS TODAY in each request), so every idea is anchored in code the student uses every day.

Write so it makes the student WANT to read: open on the concrete problem (the hook), build up the idea step by step, show the real code involved (short excerpts in backticks), explain the trade-offs and the traps, then show where the same idea appears outside NEXUS (other apps, famous systems, everyday analogies) and one thing to try. No filler, no generic encyclopedia tone; a curious, precise, friendly voice.`

const TERM_SCHEMA = {
  type: 'OBJECT',
  properties: {
    key: { type: 'STRING' },
    en: { type: 'STRING' },
    fr: { type: 'STRING' },
    es: { type: 'STRING' },
    definitionEn: { type: 'STRING' },
    definitionFr: { type: 'STRING' },
  },
  required: ['key', 'en', 'fr', 'es', 'definitionEn', 'definitionFr'],
}

// Mel, 2026-10-05 — the code card: a few real lines, explained a chunk at a
// time for a reader who may not know the language.
const CODE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    file: { type: 'STRING' },
    language: { type: 'STRING' },
    steps: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { code: { type: 'STRING' }, en: { type: 'STRING' }, fr: { type: 'STRING' } },
        required: ['code', 'en', 'fr'],
      },
    },
  },
  required: ['file', 'language', 'steps'],
}

const codeSchema = z.object({
  file: z.string().trim(),
  language: z.string().trim().min(1).max(40),
  steps: z
    .array(
      z.object({
        code: z.string().min(1),
        en: z.string().trim().min(1).max(1_200),
        fr: z.string().trim().min(1).max(1_200),
      }),
    )
    .min(1)
    .max(12),
})

const LESSON_SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    summary: { type: 'STRING' },
    body: { type: 'STRING' },
    terms: { type: 'ARRAY', items: TERM_SCHEMA },
    questions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          type: { type: 'STRING', enum: ['choice', 'open'] },
          question: { type: 'STRING' },
          choices: { type: 'ARRAY', items: { type: 'STRING' } },
          answerIndex: { type: 'INTEGER' },
          expected: { type: 'STRING' },
        },
        // Every field, for both types: left optional, Gemini dropped the
        // answerIndex and the whole lesson failed. Zod strips the unused ones.
        required: ['type', 'question', 'choices', 'answerIndex', 'expected'],
      },
    },
    code: CODE_SCHEMA,
  },
  required: ['title', 'summary', 'body', 'terms', 'questions', 'code'],
}

const termSchema = z.object({
  key: z.string().trim().min(1).max(80),
  en: z.string().trim().min(1).max(120),
  fr: z.string().trim().min(1).max(120),
  es: z.string().trim().min(1).max(120),
  definitionEn: z.string().trim().min(1).max(600),
  definitionFr: z.string().trim().min(1).max(600),
})

const questionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('choice'),
    question: z.string().trim().min(1),
    choices: z.array(z.string().trim().min(1)).length(4),
    answerIndex: z.number().int().min(0).max(3),
  }),
  z.object({ type: z.literal('open'), question: z.string().trim().min(1), expected: z.string().trim().min(1) }),
])

const lessonSchema = z.object({
  title: z.string().trim().min(1).max(160),
  summary: z.string().trim().min(1).max(600),
  body: z.string().trim().min(1),
  terms: z.array(termSchema).min(3).max(20),
  questions: z.array(questionSchema).min(2).max(6),
})

const TRANSLATION_SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    summary: { type: 'STRING' },
    body: { type: 'STRING' },
    questions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          question: { type: 'STRING' },
          choices: { type: 'ARRAY', items: { type: 'STRING' } },
          expected: { type: 'STRING' },
        },
        required: ['question'],
      },
    },
  },
  required: ['title', 'summary', 'body', 'questions'],
}

const translationSchema = z.object({
  title: z.string().trim().min(1).max(200),
  summary: z.string().trim().min(1).max(800),
  body: z.string().trim().min(1),
  questions: z.array(
    z.object({ question: z.string().trim().min(1), choices: z.array(z.string()).optional(), expected: z.string().optional() }),
  ),
})

interface StoredQuestion {
  id: string
  type: 'choice' | 'open'
  answerIndex?: number
  en: { question: string; choices?: string[]; expected?: string }
  fr: { question: string; choices?: string[]; expected?: string }
}

interface LessonContent {
  en: { title: string; body: string; summary?: string }
  fr: { title: string; body: string; summary?: string }
  terms: string[]
  questions: StoredQuestion[]
  // Mel, 2026-10-05 — absent on a lesson written before (backfillCode), null
  // when none could be written.
  code?: TechLessonCode | null
  // The concept as it was when taught (a topic's concepts live in the
  // database, not the code); absent on the first lessons, read from the syllabus.
  conceptTitle?: string
  domain?: string
  topicId?: string
  topicTitle?: string
  // Mel, 2026-10-10: when written from today's code, and that code's
  // fingerprint (lessonIsStale).
  writtenAt?: string
  codeHash?: string
}

function lessonMeta(conceptId: string, content: LessonContent) {
  const concept = conceptById(conceptId)
  return {
    conceptTitle: content.conceptTitle ?? concept?.title ?? conceptId,
    domain: content.domain ?? concept?.domain ?? 'architecture',
    topicId: content.topicId ?? NEXUS,
    topicTitle: content.topicTitle ?? 'NEXUS',
  }
}

const normalizeKey = (key: string) => key.trim().toLowerCase()

// Every [[shown|key]] must name a defined term: an unknown key keeps its text
// but loses the link rather than opening an empty bubble.
function keepKnownTerms(body: string, keys: Set<string>): string {
  return body.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, (whole, shown: string, key: string) =>
    keys.has(normalizeKey(key)) ? `[[${shown}|${normalizeKey(key)}]]` : shown,
  )
}

export async function writeLesson(
  concept: Pick<LearningConcept, 'title' | 'domain' | 'level' | 'hook' | 'topicId' | 'topicTitle'>,
  level: number,
  excerpts: string,
): Promise<{ content: LessonContent; terms: TechTermEntry[] }> {
  const depth =
    level <= 1
      ? 'the idea itself and why it exists'
      : level === 2
        ? 'how it works under the hood, step by step'
        : level === 3
          ? 'the fine print: edge cases, failure modes, performance and security trade-offs'
          : 'expert depth: design alternatives, internals, how you would build it yourself'
  const nexus = concept.topicId === NEXUS
  const sections = nexus
    ? 'the problem, the idea, how NEXUS does it (with the code), why this choice (the alternatives NEXUS could have used, the project\'s real reasons when the excerpts give them — never invent a reason, say when it\'s your own assessment — and what the other options would have gained or lost), trade-offs and traps, the same idea elsewhere (2–3 other uses), something to try'
    : 'the problem, the idea, how it works, why it is done this way rather than the alternatives (and what each would gain or lose), where it shows up in NEXUS or in the tools the student uses (only if it genuinely does), trade-offs and traps, 2–3 real-world uses, something to try'
  const written = await generateJson(
    `${await nexusToday(repoDir())}

${nexus ? '' : `Topic of the month: ${concept.topicTitle}.\n`}Concept: ${concept.title} (domain: ${concept.domain}).
Depth for this lesson (level ${level}/${MAX_LEVEL}): ${depth}.${level > concept.level ? ' The student has already met this concept; go deeper than a first introduction and do not repeat the basics.' : ''}
Hook — open on this ${nexus ? 'real NEXUS situation' : 'question'}: ${concept.hook}

${nexus ? `Relevant NEXUS code:\n${excerpts || '(no file available — rely on the hook and general knowledge of this stack)'}` : 'This concept is beyond NEXUS: teach it on its own, and connect it to NEXUS only where it truly fits.'}

Write the lesson in English:
- title: catchy, specific.
- summary: the concept defined like a dictionary entry — one to three plain sentences, at most 60 words, no example, no code, no term marks. It is what the student reads first; the body is the longer explanation behind it.
- body: about 400 words (a two-minute read), never padded: only what the concept needs. Plain text: paragraphs separated by a blank line, "## " for section headings, \`backticks\` for code and names. Sections: ${sections}.${concept.domain === 'decision' ? '\n- This concept IS a decision: make the comparison of the alternatives the heart of the lesson, grounded in the decision records above.' : ''}
- Mark every technical term the first time it appears as [[shown text|key]] where key is the canonical English term in lower case (e.g. [[idempotent|idempotency]]).
- terms: one entry per key used in the body (5 to 15): key, en, fr, es (the term in English, French, Spanish), definitionEn and definitionFr (one or two plain sentences).
- questions: three "choice" questions (4 choices each, answerIndex 0–3, only one right, testing understanding rather than memory) and one "open" question with the expected answer in 2–4 sentences.
- ${codeInstructions(nexus ? excerpts : '')}`,
    MENTOR,
    LESSON_SCHEMA,
    { timeoutMs: LESSON_TIMEOUT_MS, temperature: 0.7, ...OPUS },
  )
  const english = lessonSchema.parse(written)
  // Its own check: a lesson without a usable code card is still a lesson.
  const code = checkedCode((written as { code?: unknown } | null)?.code, nexus ? excerpts : '')
  if (wordCount(english.body) < MIN_WORDS) {
    throw new Error(`lesson too short (${wordCount(english.body)} words)`)
  }
  const terms = english.terms.map((term) => ({ ...term, key: normalizeKey(term.key) }))
  const keys = new Set(terms.map((term) => term.key))
  const bodyEn = keepKnownTerms(english.body, keys)

  const french = translationSchema.parse(
    await generateJson(
      `Translate this lesson into natural, precise French for a French student (the summary too, still a dictionary-style definition). Keep the structure (blank lines, "## " headings, backticks) and every [[shown|key]] mark: translate the shown text, never the key. Keep the questions in the same order; translate choices and expected answers.

${JSON.stringify({
  title: english.title,
  summary: english.summary,
  body: bodyEn,
  questions: english.questions.map((question) =>
    question.type === 'choice'
      ? { question: question.question, choices: question.choices }
      : { question: question.question, expected: question.expected },
  ),
})}`,
      'You are a careful technical translator from English to French.',
      TRANSLATION_SCHEMA,
      { timeoutMs: LESSON_TIMEOUT_MS, ...OPUS },
    ),
  )
  if (french.questions.length !== english.questions.length) {
    throw new Error('translation lost questions')
  }

  const questions: StoredQuestion[] = english.questions.map((question, index) => {
    const fr = french.questions[index]!
    return question.type === 'choice'
      ? {
          id: randomUUID(),
          type: 'choice',
          answerIndex: question.answerIndex,
          en: { question: question.question, choices: question.choices },
          fr: { question: fr.question, choices: fr.choices?.length === 4 ? fr.choices : question.choices },
        }
      : {
          id: randomUUID(),
          type: 'open',
          en: { question: question.question, expected: question.expected },
          fr: { question: fr.question, expected: fr.expected ?? question.expected },
        }
  })
  return {
    content: {
      en: { title: english.title, summary: english.summary, body: bodyEn },
      fr: { title: french.title, summary: french.summary, body: keepKnownTerms(french.body, keys) },
      terms: [...keys],
      questions,
      code,
    },
    terms,
  }
}

const LATEST_FIRST = [{ date: 'desc' as const }, { createdAt: 'desc' as const }]

// Today's lessons that count towards LESSONS_PER_DAY, oldest first.
function todaysLessons(prisma: Pick<PrismaClient, 'techLesson'>, userId: string, today: string) {
  return prisma.techLesson.findMany({
    where: { userId, date: dayDate(today), OR: [{ familiarity: null }, { familiarity: { not: 'known' } }] },
    orderBy: { createdAt: 'asc' },
  })
}

// Whether a lesson is still to write: fewer than LESSONS_PER_DAY that day —
// or, `after` a lesson tagged known (Mel, 2026-09-30), that lesson is still
// the latest one already shown (the days ahead don't count).
async function lessonNeeded(
  prisma: Pick<PrismaClient, 'techLesson'>,
  userId: string,
  today: string,
  after?: string,
): Promise<boolean> {
  if (after) {
    const latest = await prisma.techLesson.findFirst({
      where: { userId, date: { lte: dayDate(today) } },
      orderBy: LATEST_FIRST,
    })
    return latest?.id === after && latest.familiarity === 'known'
  }
  return (await todaysLessons(prisma, userId, today)).length < LESSONS_PER_DAY
}

// A lesson of `day` (today by default, or a day ahead), written once
// (serialized per user); or the one replacing a lesson tagged known
// (`after`, always today). Returns what happened.
export async function prepareLesson(
  prisma: PrismaClient,
  now = new Date(),
  forUser?: string,
  after?: string,
  day?: string,
): Promise<'created' | 'exists' | 'no_user' | 'nothing_to_teach'> {
  const userId = forUser ?? (await firstUserId(prisma))
  if (!userId) return 'no_user'
  const today = after ? parisDate(now) : (day ?? parisDate(now))
  if (!(await lessonNeeded(prisma, userId, today, after))) return 'exists'
  const picked = await pickConcept(prisma, userId, today)
  if (!picked) return 'nothing_to_teach'
  const { content, terms } = await writeLesson(picked.concept, picked.level, await codeExcerpts(picked.concept))
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`tech-lesson:${userId}`}, 0))`
    if (!(await lessonNeeded(tx, userId, today, after))) return 'exists'
    for (const term of terms) {
      // The first definition stays: a term reads the same in every lesson.
      await tx.techTerm.upsert({ where: { key: term.key }, create: term, update: {} })
    }
    await tx.techLesson.create({
      data: {
        userId,
        conceptId: picked.concept.id,
        level: picked.level,
        date: dayDate(today),
        content: {
          ...content,
          conceptTitle: picked.concept.title,
          domain: picked.concept.domain,
          topicId: picked.concept.topicId,
          topicTitle: picked.concept.topicTitle,
          ...(picked.concept.topicId === NEXUS ? await freshness(conceptById(picked.concept.id), now) : {}),
        } as object,
      },
    })
    return 'created' as const
  })
}

// Mel, 2026-10-10 — « toutes les leçons sont désormais disponibles »: the
// lesson of a concept Mel opens in the library, at the level it is due
// (one deeper once validated or acquired), unless one waits unread.
export async function prepareConceptLesson(
  prisma: PrismaClient,
  userId: string,
  conceptId: string,
  now = new Date(),
): Promise<'created' | 'exists' | 'unknown_concept'> {
  const [{ concepts }, progress] = await Promise.all([
    loadConcepts(prisma, userId),
    prisma.techConceptProgress.findUnique({ where: { userId_conceptId: { userId, conceptId } } }),
  ])
  const concept = concepts.find((item) => item.id === conceptId)
  if (!concept) return 'unknown_concept'
  const unread = await prisma.techLesson.findFirst({ where: { userId, conceptId, familiarity: null } })
  if (unread) return 'exists'
  const level = !progress
    ? concept.level
    : progress.stage === 'learning'
      ? progress.level
      : Math.min(MAX_LEVEL, progress.level + 1)
  const { content, terms } = await writeLesson(concept, level, await codeExcerpts(concept))
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`tech-lesson:${userId}`}, 0))`
    if (await tx.techLesson.findFirst({ where: { userId, conceptId, familiarity: null } })) return 'exists'
    for (const term of terms) {
      await tx.techTerm.upsert({ where: { key: term.key }, create: term, update: {} })
    }
    await tx.techLesson.create({
      data: {
        userId,
        conceptId: concept.id,
        level,
        date: dayDate(parisDate(now)),
        content: {
          ...content,
          conceptTitle: concept.title,
          domain: concept.domain,
          topicId: concept.topicId,
          topicTitle: concept.topicTitle,
          ...(concept.topicId === NEXUS ? await freshness(conceptById(concept.id), now) : {}),
        } as object,
      },
    })
    return 'created' as const
  })
}

// The lessons still to write, one after the other (each pick sees the one
// before): today's, and from AHEAD_FROM on the next day's too (Mel,
// 2026-10-05). Returns, per day, how many were written or why none was.
export async function prepareDayLessons(prisma: PrismaClient, now = new Date(), forUser?: string): Promise<string> {
  const today = parisDate(now)
  const days = parisTime(now) >= AHEAD_FROM ? [today, addDays(today, 1)] : [today]
  const outcomes: string[] = []
  for (const day of days) {
    let created = 0
    let outcome: string = 'exists'
    for (let i = 0; i < LESSONS_PER_DAY; i += 1) {
      outcome = await prepareLesson(prisma, now, forUser, undefined, day)
      if (outcome !== 'created') break
      created += 1
    }
    outcomes.push(`${day}: ${created > 0 ? `${created} created` : outcome}`)
  }
  return outcomes.join(', ')
}

const SUMMARY_SCHEMA = {
  type: 'OBJECT',
  properties: { en: { type: 'STRING' }, fr: { type: 'STRING' } },
  required: ['en', 'fr'],
}
const summarySchema = z.object({ en: z.string().trim().min(1).max(600), fr: z.string().trim().min(1).max(800) })

// Mel, 2026-09-30 — the lessons written before the short definition get one
// (once; a failure leaves the lesson as it was, tried again next time).
export async function backfillSummaries(prisma: PrismaClient): Promise<number> {
  const lessons = await prisma.techLesson.findMany({ select: { id: true, content: true } })
  let done = 0
  for (const lesson of lessons) {
    const content = lesson.content as unknown as LessonContent
    if (content.en.summary && content.fr.summary) continue
    try {
      const summary = summarySchema.parse(
        await generateJson(
          `Define the concept this lesson teaches like a dictionary entry: one to three plain sentences, at most 60 words, no example, no code, no [[term]] marks. Give it in English (en) and in natural French (fr).

Title: ${content.en.title}

${content.en.body.slice(0, EXCERPT_CHARS)}`,
          'You write precise, plain dictionary definitions of software concepts.',
          SUMMARY_SCHEMA,
          { timeoutMs: LESSON_TIMEOUT_MS },
        ),
      )
      await prisma.techLesson.update({
        where: { id: lesson.id },
        data: {
          content: {
            ...content,
            en: { ...content.en, summary: summary.en },
            fr: { ...content.fr, summary: summary.fr },
          } as object,
        },
      })
      done += 1
    } catch (err) {
      console.warn(`learning: no summary for lesson ${lesson.id}`, err)
    }
  }
  return done
}

// Mel, 2026-10-05 — the lessons written before the code card get one, a few
// per run (a failure leaves the lesson as it was, tried again next time; an
// unusable answer is stored as null, not asked again).
export async function backfillCode(prisma: PrismaClient): Promise<number> {
  const lessons = await prisma.techLesson.findMany({
    select: { id: true, conceptId: true, content: true },
    orderBy: { date: 'desc' },
  })
  let done = 0
  for (const lesson of lessons) {
    if (done >= CODE_BACKFILL_PER_RUN) break
    const content = lesson.content as unknown as LessonContent
    if (content.code !== undefined || !content.en?.body) continue
    const concept = conceptById(lesson.conceptId)
    const excerpts = (content.topicId ?? NEXUS) === NEXUS && concept ? await codeExcerpts(concept) : ''
    try {
      const written = await generateJson(
        `${await nexusToday(repoDir())}

The lesson below teaches "${content.conceptTitle ?? concept?.title ?? lesson.conceptId}". Write its code card.
${excerpts ? `\nRelevant NEXUS code:\n${excerpts}\n` : ''}
- ${codeInstructions(excerpts)}

Title: ${content.en.title}

${content.en.body.slice(0, EXCERPT_CHARS)}`,
        MENTOR,
        CODE_SCHEMA,
        { timeoutMs: LESSON_TIMEOUT_MS, ...OPUS },
      )
      await prisma.techLesson.update({
        where: { id: lesson.id },
        data: { content: { ...content, code: checkedCode(written, excerpts) } as object },
      })
      done += 1
    } catch (err) {
      console.warn(`learning: no code card for lesson ${lesson.id}`, err)
    }
  }
  return done
}

// --- Keeping lessons true to today's code --------------------------------------

// Mel, 2026-10-10 — « en adéquation avec l'app en temps réel », without
// spending the AI for nothing: a NEXUS lesson is written again only when
// opened (never at night), and only when it is stale — written before the
// lessons knew NEXUS as it is today (nexusToday), or its code really changed:
// a line of its code card no longer in its file, or (no card) the code it was
// grounded in no longer the same. An edit elsewhere in the file doesn't
// count; the plans under _bmad-output/ are history and never do.
export const NEXUS_TODAY_SINCE = new Date('2026-10-10T15:30:00+02:00')

// The code a concept is grounded in (its plans left out), as a fingerprint.
export async function codeFingerprint(concept: Pick<TechConcept, 'files'>, root = repoDir()): Promise<string> {
  const code = await codeExcerpts({ files: concept.files.filter((spec) => !spec.startsWith('_bmad-output/')) }, root)
  return createHash('sha256').update(code).digest('hex')
}

// Every line of the code card still in its file (indentation aside).
async function cardStillTrue(file: string, code: TechLessonCode, root: string): Promise<boolean> {
  const full = path.resolve(root, file)
  if (!full.startsWith(path.resolve(root) + path.sep)) return true
  let text: string
  try {
    text = await readFile(full, 'utf-8')
  } catch {
    return false
  }
  const lines = new Set(text.split('\n').map((line) => line.trim()))
  return code.steps.every((step) =>
    step.code
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .every((line) => lines.has(line)),
  )
}

export async function lessonIsStale(
  row: { conceptId: string; createdAt: Date; content: unknown },
  root = repoDir(),
): Promise<boolean> {
  const content = row.content as (LessonContent & { codeHash?: string }) | null
  if (!content?.en?.body || (content.topicId ?? NEXUS) !== NEXUS) return false
  const concept = conceptById(row.conceptId)
  if (!concept) return false
  const written = content.writtenAt ? new Date(content.writtenAt) : row.createdAt
  if (written < NEXUS_TODAY_SINCE) return true
  if (content.code?.file) return !(await cardStillTrue(content.code.file, content.code, root))
  if (content.codeHash) return content.codeHash !== (await codeFingerprint(concept, root))
  return false
}

export async function refreshLesson(prisma: PrismaClient, lessonId: string, now = new Date()): Promise<'refreshed' | 'fresh' | 'missing'> {
  const row = await prisma.techLesson.findUnique({ where: { id: lessonId } })
  if (!row) return 'missing'
  if (!(await lessonIsStale(row))) return 'fresh'
  const concept = conceptById(row.conceptId)!
  const before = row.content as unknown as LessonContent
  const { content, terms } = await writeLesson(
    { ...concept, topicId: NEXUS, topicTitle: 'NEXUS' },
    row.level,
    await codeExcerpts(concept),
  )
  await prisma.$transaction(async (tx) => {
    for (const term of terms) {
      await tx.techTerm.upsert({ where: { key: term.key }, create: term, update: {} })
    }
    await tx.techLesson.update({
      where: { id: row.id },
      data: {
        content: {
          ...content,
          conceptTitle: concept.title,
          domain: concept.domain,
          topicId: before.topicId ?? NEXUS,
          topicTitle: before.topicTitle ?? 'NEXUS',
          ...(await freshness(concept, now)),
        } as object,
      },
    })
  })
  return 'refreshed'
}

// What a lesson keeps of the code it was written from.
async function freshness(concept: Pick<TechConcept, 'files'> | undefined, now: Date) {
  return { writtenAt: now.toISOString(), ...(concept?.files.length ? { codeHash: await codeFingerprint(concept) } : {}) }
}

// --- Serving lessons --------------------------------------------------------------

function toTerm(row: {
  key: string
  en: string
  fr: string
  es: string
  definitionEn: string
  definitionFr: string
}): TechTermEntry {
  return { key: row.key, en: row.en, fr: row.fr, es: row.es, definitionEn: row.definitionEn, definitionFr: row.definitionFr }
}

// The evening QCM: the lesson's choice questions but the first (Sunday's).
function eveningQuestions(content: LessonContent): TechEveningQuestion[] {
  return content.questions
    .filter((question) => question.type === 'choice')
    .slice(1)
    .map((question) => ({
      id: question.id,
      answerIndex: question.answerIndex ?? 0,
      en: { question: question.en.question, choices: question.en.choices ?? [] },
      fr: { question: question.fr.question, choices: question.fr.choices ?? question.en.choices ?? [] },
    }))
}

type LessonRowWithTag = {
  id: string
  conceptId: string
  level: number
  date: Date
  readAt: Date | null
  content: unknown
  familiarity: string | null
  eveningRight: number | null
  eveningTotal: number | null
}

async function toApiLesson(prisma: PrismaClient, row: LessonRowWithTag): Promise<TechLesson> {
  const content = row.content as LessonContent
  const terms = await prisma.techTerm.findMany({ where: { key: { in: content.terms } } })
  return {
    id: row.id,
    conceptId: row.conceptId,
    ...lessonMeta(row.conceptId, content),
    level: row.level,
    date: dayKey(row.date),
    readAt: row.readAt?.toISOString() ?? null,
    readingMinutes: readingMinutes(content.en.body),
    en: content.en,
    fr: content.fr,
    terms: terms.map(toTerm),
    evening: eveningQuestions(content),
    code: content.code ?? null,
    familiarity: (row.familiarity as Familiarity | null) ?? null,
    eveningScore:
      row.eveningRight !== null && row.eveningTotal !== null ? { right: row.eveningRight, total: row.eveningTotal } : null,
  }
}

export async function today(fastify: FastifyInstance, userId: string, now = new Date()): Promise<LearningToday> {
  const prisma = fastify.prisma as unknown as PrismaClient
  const todayKey = parisDate(now)
  const [latest, ofToday, quiz, progress, { concepts }, ahead] = await Promise.all([
    prisma.techLesson.findFirst({ where: { userId, date: { lte: dayDate(todayKey) } }, orderBy: LATEST_FIRST }),
    todaysLessons(prisma, userId, todayKey),
    latestQuiz(prisma, userId),
    prisma.techConceptProgress.groupBy({ by: ['stage'], where: { userId }, _count: { _all: true } }),
    loadConcepts(prisma, userId),
    prisma.techLesson.findMany({
      where: { userId, date: { gt: dayDate(todayKey) } },
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
    }),
  ])
  const count = (stage: ConceptStage) => progress.find((row) => row.stage === stage)?._count._all ?? 0
  // Today's first lesson not finished (tagged) yet; else the latest.
  const shown = ofToday.find((lesson) => lesson.familiarity === null) ?? latest
  return {
    lesson: shown ? await toApiLesson(prisma, shown) : null,
    isToday: shown ? dayKey(shown.date) === todayKey : false,
    remainingToday: Math.max(0, LESSONS_PER_DAY - ofToday.length),
    quiz: quiz
      ? { id: quiz.id, questionCount: (quiz.questions as unknown as StoredQuizQuestion[]).length, completed: quiz.completedAt !== null }
      : null,
    progress: {
      learning: count('learning'),
      validated: count('validated'),
      acquired: count('acquired'),
      total: concepts.length,
    },
    upcoming: await Promise.all(ahead.map((row) => toApiLesson(prisma, row))),
  }
}

export async function listLessons(
  fastify: FastifyInstance,
  userId: string,
  now = new Date(),
): Promise<TechLessonSummary[]> {
  // The days ahead stay out until their day (they come with today()).
  const rows = await fastify.prisma.techLesson.findMany({
    where: { userId, date: { lte: dayDate(parisDate(now)) } },
    orderBy: LATEST_FIRST,
    take: 60,
  })
  return rows.map((row) => ({
    id: row.id,
    conceptId: row.conceptId,
    conceptTitle: lessonMeta(row.conceptId, row.content as unknown as LessonContent).conceptTitle,
    date: dayKey(row.date),
    level: row.level,
    readAt: row.readAt?.toISOString() ?? null,
    title: (row.content as unknown as LessonContent).en.title,
    familiarity: (row.familiarity as Familiarity | null) ?? null,
  }))
}

async function ownLesson(fastify: FastifyInstance, userId: string, id: string) {
  const lesson = await fastify.prisma.techLesson.findFirst({ where: { id, userId } })
  if (!lesson) throw new NexusError('LESSON_NOT_FOUND', 404, 'Lesson not found')
  return lesson
}

export async function getLesson(fastify: FastifyInstance, userId: string, id: string): Promise<TechLesson> {
  return toApiLesson(fastify.prisma as unknown as PrismaClient, await ownLesson(fastify, userId, id))
}

// Read: the concept enters "learning" (a review lesson keeps its stage and
// records the deeper level).
export async function markRead(fastify: FastifyInstance, userId: string, id: string): Promise<void> {
  const lesson = await ownLesson(fastify, userId, id)
  await fastify.prisma.$transaction([
    fastify.prisma.techLesson.update({ where: { id }, data: { readAt: lesson.readAt ?? new Date() } }),
    fastify.prisma.techConceptProgress.upsert({
      where: { userId_conceptId: { userId, conceptId: lesson.conceptId } },
      create: { userId, conceptId: lesson.conceptId, level: lesson.level },
      update: { level: lesson.level },
    }),
  ])
}

// --- Quizzes: Sunday's, the 1st of the month's, the mock interview -----------------

interface StoredQuizQuestion extends StoredQuestion {
  conceptId: string
  lessonId: string
  conceptTitle?: string
  topicId?: string
  topicTitle?: string
}

interface StoredResult extends TechQuizResult {
  conceptId: string
}

// A mock-interview question: graded, but moves no concept.
export const INTERVIEW = 'interview'
const MONTHLY_PAST_SAMPLE = 4

type LessonRow = { id: string; conceptId: string; content: unknown }

// One choice and the open question of each lesson (the open one only when
// `openToo`), tagged with its concept and topic.
function questionsOf(lessons: LessonRow[], openToo = true): StoredQuizQuestion[] {
  return lessons.flatMap((lesson) => {
    const content = lesson.content as LessonContent
    const meta = lessonMeta(lesson.conceptId, content)
    const choice = content.questions.find((question) => question.type === 'choice')
    const open = openToo ? content.questions.find((question) => question.type === 'open') : undefined
    return [choice, open]
      .filter((question): question is StoredQuestion => question !== undefined)
      .map((question) => ({
        ...question,
        conceptId: lesson.conceptId,
        lessonId: lesson.id,
        conceptTitle: meta.conceptTitle,
        topicId: meta.topicId,
        topicTitle: meta.topicTitle,
      }))
  })
}

async function latestLessonOf(prisma: PrismaClient, userId: string, conceptId: string) {
  return prisma.techLesson.findFirst({ where: { userId, conceptId }, orderBy: { date: 'desc' } })
}

// The week's read lessons, plus the concepts missed at a previous quiz.
export async function prepareWeeklyQuiz(
  prisma: PrismaClient,
  now = new Date(),
  forUser?: string,
): Promise<'created' | 'exists' | 'no_user' | 'nothing'> {
  const userId = forUser ?? (await firstUserId(prisma))
  if (!userId) return 'no_user'
  const monday = mondayOf(parisDate(now))
  if (await prisma.techQuiz.findUnique({ where: { userId_kind_periodStart: { userId, kind: 'weekly', periodStart: dayDate(monday) } } })) {
    return 'exists'
  }
  const [week, missed] = await Promise.all([
    prisma.techLesson.findMany({
      where: {
        userId,
        readAt: { not: null },
        // Already known (the evening tag): not asked again. Spelled out: in
        // SQL, NOT (familiarity = 'known') also drops the untagged (NULL) ones.
        OR: [{ familiarity: null }, { familiarity: { not: 'known' } }],
        date: { gte: dayDate(monday), lte: dayDate(addDays(monday, 6)) },
      },
      orderBy: { date: 'asc' },
    }),
    prisma.techConceptProgress.findMany({ where: { userId, stage: 'learning', fails: { gt: 0 } } }),
  ])
  const lessons: LessonRow[] = [...week]
  for (const row of missed) {
    if (lessons.some((lesson) => lesson.conceptId === row.conceptId)) continue
    const latest = await latestLessonOf(prisma, userId, row.conceptId)
    if (latest) lessons.push(latest)
  }
  const questions = questionsOf(lessons)
  if (questions.length === 0) return 'nothing'
  await prisma.techQuiz.create({
    data: { userId, kind: 'weekly', periodStart: dayDate(monday), questions: questions as unknown as object },
  })
  return 'created'
}

// On the 1st: the past month's read lessons, and a few concepts from before
// (validated or acquired, any topic) mixed in — interleaving keeps them alive.
export async function prepareMonthlyQuiz(
  prisma: PrismaClient,
  now = new Date(),
  forUser?: string,
  random: () => number = Math.random,
): Promise<'created' | 'exists' | 'no_user' | 'nothing'> {
  const userId = forUser ?? (await firstUserId(prisma))
  if (!userId) return 'no_user'
  const first = `${parisDate(now).slice(0, 7)}-01`
  if (await prisma.techQuiz.findUnique({ where: { userId_kind_periodStart: { userId, kind: 'monthly', periodStart: dayDate(first) } } })) {
    return 'exists'
  }
  const previousFirst = `${addDays(first, -1).slice(0, 7)}-01`
  const [month, older] = await Promise.all([
    prisma.techLesson.findMany({
      where: { userId, readAt: { not: null }, date: { gte: dayDate(previousFirst), lt: dayDate(first) } },
      orderBy: { date: 'asc' },
    }),
    prisma.techConceptProgress.findMany({ where: { userId, stage: { in: ['validated', 'acquired'] } } }),
  ])
  // One lesson per concept (its latest in the month).
  const byConcept = new Map<string, LessonRow>()
  for (const lesson of month) byConcept.set(lesson.conceptId, lesson)
  // Drawn among the older concepts that have a lesson to ask from.
  const olderIds = older.map((row) => row.conceptId).filter((id) => !byConcept.has(id))
  const latestOlder = new Map<string, LessonRow>()
  for (const lesson of await prisma.techLesson.findMany({
    where: { userId, conceptId: { in: olderIds } },
    orderBy: { date: 'desc' },
  })) {
    if (!latestOlder.has(lesson.conceptId)) latestOlder.set(lesson.conceptId, lesson)
  }
  const pastLessons = [...latestOlder.values()]
    .map((lesson) => ({ lesson, order: random() }))
    .sort((a, b) => a.order - b.order)
    .slice(0, MONTHLY_PAST_SAMPLE)
    .map(({ lesson }) => lesson)
  const questions = [...questionsOf([...byConcept.values()]), ...questionsOf(pastLessons, false)]
  if (questions.length === 0) return 'nothing'
  await prisma.techQuiz.create({
    data: { userId, kind: 'monthly', periodStart: dayDate(first), questions: questions as unknown as object },
  })
  return 'created'
}

function toApiQuiz(row: {
  id: string
  kind: string
  periodStart: Date
  completedAt: Date | null
  questions: unknown
  answers: unknown
}): TechQuiz {
  const questions = row.questions as StoredQuizQuestion[]
  return {
    id: row.id,
    kind: row.kind as TechQuiz['kind'],
    periodStart: dayKey(row.periodStart),
    completedAt: row.completedAt?.toISOString() ?? null,
    // Never the expected answer.
    questions: questions.map(
      (question): TechQuizQuestion => ({
        id: question.id,
        conceptId: question.conceptId,
        type: question.type,
        en: { question: question.en.question, ...(question.en.choices && { choices: question.en.choices }) },
        fr: { question: question.fr.question, ...(question.fr.choices && { choices: question.fr.choices }) },
      }),
    ),
    results: row.answers
      ? (row.answers as StoredResult[]).map(({ conceptId: _concept, ...result }) => result)
      : null,
  }
}

// A quiz waiting for answers first (whatever its kind), else the latest.
export async function latestQuiz(prisma: PrismaClient, userId: string) {
  return (
    (await prisma.techQuiz.findFirst({ where: { userId, completedAt: null }, orderBy: { createdAt: 'desc' } })) ??
    (await prisma.techQuiz.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' } }))
  )
}

export async function currentQuiz(fastify: FastifyInstance, userId: string): Promise<TechQuiz | null> {
  const row = await latestQuiz(fastify.prisma as unknown as PrismaClient, userId)
  return row ? toApiQuiz(row) : null
}

const GRADE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    grades: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { id: { type: 'STRING' }, correct: { type: 'BOOLEAN' }, feedback: { type: 'STRING' } },
        required: ['id', 'correct', 'feedback'],
      },
    },
  },
  required: ['grades'],
}
const gradeSchema = z.object({
  grades: z.array(z.object({ id: z.string(), correct: z.boolean(), feedback: z.string().trim().min(1) })),
})

// Choices are graded here; open answers by Gemini (in the language asked),
// then each concept moves on (all its questions right) or back to learning.
// A topic-of-the-month concept newly validated also lands in the Vent, as a
// notion from that "school".
export async function submitQuiz(
  fastify: FastifyInstance,
  userId: string,
  quizId: string,
  answers: TechQuizAnswer[],
  now = new Date(),
): Promise<TechQuiz> {
  const prisma = fastify.prisma as unknown as PrismaClient
  const quiz = await prisma.techQuiz.findFirst({ where: { id: quizId, userId } })
  if (!quiz) throw new NexusError('QUIZ_NOT_FOUND', 404, 'Quiz not found')
  if (quiz.completedAt) throw new NexusError('QUIZ_DONE', 409, 'This quiz was already answered')
  const questions = quiz.questions as unknown as StoredQuizQuestion[]
  const byId = new Map(answers.map((answer) => [answer.questionId, answer]))
  const lang = (id: string): LessonLang => byId.get(id)?.lang ?? 'en'
  const interview = quiz.kind === 'interview'

  const results: StoredResult[] = []
  const open: Array<{ question: StoredQuizQuestion; text: string }> = []
  for (const question of questions) {
    const answer = byId.get(question.id)
    const l = lang(question.id)
    if (question.type === 'choice') {
      const choices = question[l].choices ?? question.en.choices ?? []
      const picked = answer?.choiceIndex
      const correct = picked === question.answerIndex
      results.push({
        questionId: question.id,
        conceptId: question.conceptId,
        lang: l,
        answer: picked !== undefined ? (choices[picked] ?? '') : '',
        correct,
        feedback: correct
          ? l === 'fr' ? 'Exact.' : 'Right.'
          : `${l === 'fr' ? 'La bonne réponse' : 'The right answer'} : ${choices[question.answerIndex ?? 0] ?? ''}`,
      })
    } else {
      open.push({ question, text: answer?.text?.trim() ?? '' })
    }
  }

  if (open.length > 0) {
    const graded = gradeSchema.parse(
      await generateJson(
        `Grade the student's answers. For each, correct is true when the answer shows the key understanding of the expected answer (wording may differ; partial but essentially right counts). feedback: ${interview ? 'like a senior engineer after a technical interview — 3–6 sentences: what was solid, what was missing or wrong, and the complete answer' : '1–3 sentences explaining what was right or missing'}, written in the language given for that answer.

${JSON.stringify(
  open.map(({ question, text }) => ({
    id: question.id,
    language: lang(question.id) === 'fr' ? 'French' : 'English',
    question: question[lang(question.id)].question,
    expected: question[lang(question.id)].expected ?? question.en.expected,
    answer: text || '(no answer)',
  })),
)}`,
        'You are a fair, encouraging examiner for a computer-science student.',
        GRADE_SCHEMA,
        { claude: 'sonnet' },
      ),
    )
    for (const { question, text } of open) {
      const grade = graded.grades.find((row) => row.id === question.id)
      results.push({
        questionId: question.id,
        conceptId: question.conceptId,
        lang: lang(question.id),
        answer: text,
        correct: text.length > 0 && (grade?.correct ?? false),
        feedback: grade?.feedback ?? '',
      })
    }
  }

  const todayKey = parisDate(now)
  const concepts = [...new Set(questions.map((question) => question.conceptId))].filter((id) => id !== INTERVIEW)
  await prisma.$transaction(async (tx) => {
    for (const conceptId of concepts) {
      const correct = results.filter((result) => result.conceptId === conceptId).every((result) => result.correct)
      const current = await tx.techConceptProgress.findUnique({ where: { userId_conceptId: { userId, conceptId } } })
      const stage = (current?.stage as ConceptStage | undefined) ?? 'learning'
      const next = nextProgress(stage, correct, todayKey)
      const data = {
        stage: next.stage,
        nextReviewAt: next.nextReviewAt ? dayDate(next.nextReviewAt) : null,
        ...(correct ? { passes: { increment: 1 } } : { fails: { increment: 1 } }),
      }
      await tx.techConceptProgress.upsert({
        where: { userId_conceptId: { userId, conceptId } },
        create: { userId, conceptId, stage: next.stage, nextReviewAt: data.nextReviewAt, passes: correct ? 1 : 0, fails: correct ? 0 : 1 },
        update: data,
      })
      const question = questions.find((row) => row.conceptId === conceptId)
      if (stage === 'learning' && next.stage === 'validated' && question?.topicId && question.topicId !== NEXUS) {
        await tx.card.create({
          data: {
            userId,
            kind: 'notion',
            title: question.conceptTitle ?? conceptId,
            body: question.en.question,
            source: `Leçons · ${question.topicTitle ?? 'Savoir'}`,
            origin: 'ai',
          },
        })
      }
    }
    await tx.techQuiz.update({
      where: { id: quiz.id },
      data: { answers: results as unknown as object, completedAt: new Date() },
    })
  })
  return toApiQuiz({ ...quiz, answers: results, completedAt: new Date() })
}
