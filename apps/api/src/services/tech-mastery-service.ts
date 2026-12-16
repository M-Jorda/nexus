import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { PrismaClient } from '@prisma/client'
import { z } from 'zod'
import type { AskNexusAnswer, LearningCoverage, LessonLang, TechQuiz } from '@nexus/types'
import { TECH_CURRICULUM } from '../data/tech-curriculum.js'
import { NexusError } from '../lib/nexus-error.js'
import { dayDate, parisDate } from '../lib/day-keys.js'
import { generateJson } from './ai/llm-chat-service.js'
import { nexusToday } from '../lib/nexus-today.js'
import { claudeEnabled, runClaude } from './ai/claude-cli.js'
import { currentQuiz, excerptOf, INTERVIEW, repoDir } from './tech-learning-service.js'

// Mel, 2026-09-28 — knowing NEXUS inside out: ask anything about the project
// (answered from its real files), a mock technical interview, and which part
// of the code the lessons have explained so far.

const SOURCE_DIRS = ['apps/api/src', 'apps/api/prisma', 'apps/mobile/app', 'apps/mobile/src', 'packages/types/src', 'infrastructure']
const DOC_FILES = [
  '_bmad-output/planning-artifacts/architecture.md',
  '_bmad-output/planning-artifacts/prds/prd-NEXUS-2026-06-18/addendum.md',
  '_bmad-output/planning-artifacts/hosting-comparison-2026-07-23.md',
  'README.md',
]
const SOURCE_EXT = /\.(ts|tsx|prisma|sql|yml|yaml|sh|json|js)$/
const SKIP = /(^|\/)(node_modules|dist|build|android|ios|\.expo|migrations|__tests__)(\/|$)|\.test\.tsx?$/
const MAX_PICKED = 6
const ASK_TIMEOUT_MS = 90_000
// Claude searches the code before answering: a few minutes at most.
const CLAUDE_ASK_MS = 300_000
const INTERVIEW_QUESTIONS = 6

// Every source file of NEXUS, relative to the repo (tests, builds and the
// generated Android project left out).
export async function repoIndex(root = repoDir()): Promise<string[]> {
  const files: string[] = []
  async function walk(dir: string): Promise<void> {
    let entries
    try {
      entries = await readdir(path.join(root, dir), { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const rel = `${dir}/${entry.name}`
      if (SKIP.test(rel)) continue
      if (entry.isDirectory()) await walk(rel)
      else if (SOURCE_EXT.test(entry.name)) files.push(rel)
    }
  }
  for (const dir of SOURCE_DIRS) await walk(dir)
  return files.sort()
}

async function readExcerpt(root: string, file: string): Promise<string | null> {
  const full = path.resolve(root, file)
  if (!full.startsWith(path.resolve(root) + path.sep)) return null
  try {
    return excerptOf(await readFile(full, 'utf-8'), null)
  } catch {
    return null
  }
}

const PICK_SCHEMA = {
  type: 'OBJECT',
  properties: { paths: { type: 'ARRAY', items: { type: 'STRING' } } },
  required: ['paths'],
}
const ANSWER_SCHEMA = {
  type: 'OBJECT',
  properties: { answer: { type: 'STRING' }, sources: { type: 'ARRAY', items: { type: 'STRING' } } },
  required: ['answer', 'sources'],
}
const answerSchema = z.object({ answer: z.string().trim().min(1), sources: z.array(z.string()) })

// Mel, 2026-10-05 — "Demande à NEXUS" with Claude: it searches and reads the
// code itself (read-only), then answers citing what it read; only sources
// that exist are kept. Null when Claude can't (askNexus falls back).
async function askClaude(question: string, lang: LessonLang, known: Set<string>): Promise<AskNexusAnswer | null> {
  if (!claudeEnabled()) return null
  try {
    const reply = answerSchema.parse(
      await runClaude({
        prompt: `${await nexusToday(repoDir())}

Question about the NEXUS codebase (the current directory): ${question}

Search and read the files you need (read-only). Answer in ${lang === 'fr' ? 'French' : 'English'} for a computer-science student who built NEXUS and wants to master it: explain precisely, quote the code (names in \`backticks\`), say why it is done this way when the files tell, and say plainly what the files don't show rather than guessing. sources: the repo-relative paths you actually used.`,
        system: 'You are the lead engineer of NEXUS answering a question about your own codebase.',
        model: 'opus',
        schema: ANSWER_SCHEMA,
        readRepo: true,
        timeoutMs: CLAUDE_ASK_MS,
      }),
    )
    return { answer: reply.answer, sources: reply.sources.filter((file) => known.has(file)) }
  } catch (err) {
    console.warn(`ask: Claude unavailable, Gemini answers — ${String(err)}`)
    return null
  }
}

// "Demande à NEXUS": Gemini picks the relevant files from the real index
// (an invented path is dropped), then answers from them, citing its sources.
export async function askNexus(question: string, lang: LessonLang, root = repoDir()): Promise<AskNexusAnswer> {
  const index = [...(await repoIndex(root)), ...DOC_FILES]
  const known = new Set(index)
  const fromClaude = await askClaude(question, lang, known)
  if (fromClaude) return fromClaude
  const picked = z
    .object({ paths: z.array(z.string()) })
    .parse(
      await generateJson(
        `Question about the NEXUS codebase: ${question}\n\nFiles:\n${index.join('\n')}\n\nReturn the paths (at most ${MAX_PICKED}) most likely to hold the answer, copied exactly from the list.`,
        'You are a senior engineer who knows how to navigate a codebase.',
        PICK_SCHEMA,
      ),
    )
    .paths.filter((file) => known.has(file))
    .slice(0, MAX_PICKED)
  const excerpts: string[] = []
  for (const file of picked) {
    const text = await readExcerpt(root, file)
    if (text !== null) excerpts.push(`--- ${file} ---\n${text}`)
  }
  const reply = answerSchema.parse(
    await generateJson(
      `${await nexusToday(root)}

Question: ${question}

${excerpts.join('\n\n') || '(no file matched)'}

Answer in ${lang === 'fr' ? 'French' : 'English'} for a computer-science student who built NEXUS and wants to master it: explain precisely, quote the code (names in \`backticks\`), say why it is done this way when the files tell, and say plainly what the files don't show rather than guessing. sources: the paths above you actually used.`,
      'You are the lead engineer of NEXUS answering a question about your own codebase.',
      ANSWER_SCHEMA,
      { timeoutMs: ASK_TIMEOUT_MS },
    ),
  )
  return { answer: reply.answer, sources: reply.sources.filter((file) => picked.includes(file)) }
}

const INTERVIEW_SCHEMA = {
  type: 'OBJECT',
  properties: {
    questions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          questionEn: { type: 'STRING' },
          questionFr: { type: 'STRING' },
          expectedEn: { type: 'STRING' },
          expectedFr: { type: 'STRING' },
        },
        required: ['questionEn', 'questionFr', 'expectedEn', 'expectedFr'],
      },
    },
  },
  required: ['questions'],
}
const interviewSchema = z.object({
  questions: z
    .array(
      z.object({
        questionEn: z.string().trim().min(1),
        questionFr: z.string().trim().min(1),
        expectedEn: z.string().trim().min(1),
        expectedFr: z.string().trim().min(1),
      }),
    )
    .min(3)
    .max(10),
})

// A mock technical interview about NEXUS: open questions like a recruiter's,
// graded in depth; one waiting at a time.
export async function startInterview(
  fastify: FastifyInstance,
  userId: string,
  now = new Date(),
  root = repoDir(),
): Promise<TechQuiz> {
  const prisma = fastify.prisma as unknown as PrismaClient
  if (await prisma.techQuiz.findFirst({ where: { userId, kind: 'interview', completedAt: null } })) {
    throw new NexusError('INTERVIEW_PENDING', 409, 'Answer the interview already started first')
  }
  const decisions = (await readExcerpt(root, DOC_FILES[0]!)) ?? ''
  const index = await repoIndex(root)
  const generated = interviewSchema.parse(
    await generateJson(
      `${await nexusToday(root)}\n\nThe June architecture plan of NEXUS (history — the code above wins where they differ):\n${decisions}\n\nIts source files:\n${index.join('\n')}\n\nWrite ${INTERVIEW_QUESTIONS} technical interview questions a senior engineer would ask the author of NEXUS: follow a request end to end, explain a design choice and its alternatives, what happens when a component fails, how it would scale or be secured. Each with the expected answer (3–6 sentences), in English and French.`,
      'You are a demanding but fair senior engineer interviewing a candidate about the project they built.',
      INTERVIEW_SCHEMA,
      { temperature: 0.6, timeoutMs: ASK_TIMEOUT_MS, claude: 'opus', readRepo: true },
    ),
  )
  const questions = generated.questions.slice(0, INTERVIEW_QUESTIONS).map((question) => ({
    id: randomUUID(),
    type: 'open' as const,
    conceptId: INTERVIEW,
    lessonId: INTERVIEW,
    en: { question: question.questionEn, expected: question.expectedEn },
    fr: { question: question.questionFr, expected: question.expectedFr },
  }))
  await prisma.techQuiz.create({
    data: { userId, kind: 'interview', periodStart: dayDate(parisDate(now)), questions: questions as unknown as object },
  })
  return (await currentQuiz(fastify, userId))!
}

// Which source files the NEXUS syllabus explains, by area.
export async function coverage(root = repoDir()): Promise<LearningCoverage> {
  const index = await repoIndex(root)
  const covered = new Set(TECH_CURRICULUM.flatMap((concept) => concept.files.map((file) => file.split('#')[0]!)))
  const areas = new Map<string, { total: number; covered: number; uncovered: string[] }>()
  for (const file of index) {
    const area = file.split('/').slice(0, 2).join('/')
    const entry = areas.get(area) ?? { total: 0, covered: 0, uncovered: [] }
    entry.total += 1
    if (covered.has(file)) entry.covered += 1
    else entry.uncovered.push(file)
    areas.set(area, entry)
  }
  const total = index.length
  const done = index.filter((file) => covered.has(file)).length
  return {
    share: total === 0 ? 0 : Math.round((done / total) * 100) / 100,
    areas: [...areas.entries()].map(([area, entry]) => ({ area, ...entry, uncovered: entry.uncovered.slice(0, 30) })),
  }
}
