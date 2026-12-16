import type { FastifyInstance } from 'fastify'
import type { PrismaClient } from '@prisma/client'
import { z } from 'zod'
import type {
  ConceptStage,
  LearningLibrary,
  LearningTopics,
  TechLessonSummary,
  TechTermEntry,
} from '@nexus/types'
import { TECH_CURRICULUM, type TechConcept } from '../data/tech-curriculum.js'
import { NexusError } from '../lib/nexus-error.js'
import { dayDate, dayKey, parisDate } from '../lib/day-keys.js'
import { generateJson } from './ai/llm-chat-service.js'

// Mel, 2026-09-28 — what the evening lesson teaches: NEXUS first (the static
// syllabus), then a topic of the month Mel chooses once 75% of NEXUS is at
// least validated. A topic's syllabus is written by Gemini and stored; its
// concept ids carry the month ("2026-10:tcp-handshake") so they never collide.

export const NEXUS = 'nexus'
export const UNLOCK_SHARE = 0.75

export interface LearningConcept extends Omit<TechConcept, 'domain' | 'level'> {
  domain: string
  level: number
  topicId: string
  topicTitle: string
}

export const NEXUS_CONCEPTS: LearningConcept[] = TECH_CURRICULUM.map((concept) => ({
  ...concept,
  topicId: NEXUS,
  topicTitle: 'NEXUS',
}))

// Ideas only: Mel picks, or types anything else.
export const TOPIC_SUGGESTIONS = [
  'Computer networks (TCP/IP, DNS, HTTP/2 and 3)',
  'Web security (OWASP Top 10, auth, cryptography basics)',
  'Algorithms and data structures',
  'System design (scaling, caching, queues, consistency)',
  'How databases work inside (indexes, transactions, MVCC)',
  'Operating systems (processes, memory, concurrency)',
  'Distributed systems (consensus, replication, failures)',
  'Testing and software quality',
  'DevOps and CI/CD',
  'Machine learning and LLMs from the ground up',
]

interface StoredTopicConcept {
  id: string
  title: string
  domain: string
  level: number
  requires: string[]
  hook: string
}

interface TopicRow {
  id: string
  title: string
  month: string
  concepts: unknown
}

export function topicConcepts(topic: TopicRow): LearningConcept[] {
  return (topic.concepts as StoredTopicConcept[]).map((concept) => ({
    ...concept,
    files: [],
    topicId: topic.id,
    topicTitle: topic.title,
  }))
}

export async function loadConcepts(
  prisma: PrismaClient,
  userId: string,
): Promise<{ concepts: LearningConcept[]; topics: TopicRow[] }> {
  const topics = await prisma.techTopic.findMany({ where: { userId }, orderBy: { month: 'asc' } })
  return { concepts: [...NEXUS_CONCEPTS, ...topics.flatMap(topicConcepts)], topics }
}

// Share of NEXUS concepts at least validated (passed a quiz once).
export function nexusMastery(progress: Array<{ conceptId: string; stage: string }>): number {
  const done = new Set(
    progress.filter((row) => row.stage !== 'learning').map((row) => row.conceptId),
  )
  return NEXUS_CONCEPTS.filter((concept) => done.has(concept.id)).length / NEXUS_CONCEPTS.length
}

const round2 = (value: number) => Math.round(value * 100) / 100

export async function listTopics(fastify: FastifyInstance, userId: string, now = new Date()): Promise<LearningTopics> {
  const prisma = fastify.prisma as unknown as PrismaClient
  const [progress, current] = await Promise.all([
    prisma.techConceptProgress.findMany({ where: { userId }, select: { conceptId: true, stage: true } }),
    prisma.techTopic.findUnique({ where: { userId_month: { userId, month: parisDate(now).slice(0, 7) } } }),
  ])
  const mastery = nexusMastery(progress)
  return {
    mastery: round2(mastery),
    unlocked: mastery >= UNLOCK_SHARE,
    current: current ? { id: current.id, title: current.title, month: current.month } : null,
    suggestions: TOPIC_SUGGESTIONS,
  }
}

const SYLLABUS_SCHEMA = {
  type: 'OBJECT',
  properties: {
    concepts: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          slug: { type: 'STRING' },
          title: { type: 'STRING' },
          domain: { type: 'STRING' },
          level: { type: 'INTEGER' },
          requires: { type: 'ARRAY', items: { type: 'STRING' } },
          hook: { type: 'STRING' },
        },
        required: ['slug', 'title', 'domain', 'level', 'requires', 'hook'],
      },
    },
  },
  required: ['concepts'],
}

const syllabusSchema = z.object({
  concepts: z
    .array(
      z.object({
        slug: z.string().trim().min(1).max(60),
        title: z.string().trim().min(1).max(160),
        domain: z.string().trim().min(1).max(40),
        level: z.number().int().min(1).max(3),
        requires: z.array(z.string()),
        hook: z.string().trim().min(1).max(400),
      }),
    )
    .min(6)
    .max(20),
})

const slugify = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50)

// Once NEXUS is 75% validated: this month's topic, its syllabus written now.
export async function createTopic(
  fastify: FastifyInstance,
  userId: string,
  title: string,
  now = new Date(),
): Promise<{ id: string; title: string; month: string }> {
  const prisma = fastify.prisma as unknown as PrismaClient
  const progress = await prisma.techConceptProgress.findMany({
    where: { userId },
    select: { conceptId: true, stage: true },
  })
  if (nexusMastery(progress) < UNLOCK_SHARE) {
    throw new NexusError('TOPIC_LOCKED', 403, 'Validate 75% of the NEXUS concepts first')
  }
  const month = parisDate(now).slice(0, 7)
  if (await prisma.techTopic.findUnique({ where: { userId_month: { userId, month } } })) {
    throw new NexusError('TOPIC_EXISTS', 409, 'This month already has its topic')
  }
  const syllabus = syllabusSchema.parse(
    await generateJson(
      `Design a one-month syllabus on: "${title}".
The student is a computer-science student who knows the basics and has built NEXUS (an Expo/React Native offline-first phone app, a Fastify + Prisma + PostgreSQL API, Redis/BullMQ, Neo4j, Gemini).
Return 10 to 15 concepts, ordered as they should be learnt: slug (kebab-case, unique), title, domain (one word), level (1 the idea, 2 how it works, 3 the fine print — several of each), requires (slugs of earlier concepts only), hook (the concrete, intriguing question the lesson opens on, ideally tied to something the student has seen in NEXUS or daily life).`,
      'You are an expert curriculum designer for software engineering.',
      SYLLABUS_SCHEMA,
      { temperature: 0.5, claude: 'opus' },
    ),
  )
  const seen = new Set<string>()
  const concepts: StoredTopicConcept[] = []
  for (const concept of syllabus.concepts) {
    const slug = slugify(concept.slug) || slugify(concept.title)
    if (!slug || seen.has(slug)) continue
    concepts.push({
      id: `${month}:${slug}`,
      title: concept.title,
      domain: concept.domain.toLowerCase(),
      level: concept.level,
      // Only earlier concepts: a later or unknown prerequisite would lock it.
      requires: concept.requires.map(slugify).filter((id) => seen.has(id)).map((id) => `${month}:${id}`),
      hook: concept.hook,
    })
    seen.add(slug)
  }
  const topic = await prisma.techTopic.create({
    data: { userId, title: title.trim(), month, concepts: concepts as unknown as object },
  })
  return { id: topic.id, title: topic.title, month: topic.month }
}

// The Savoir tab: every topic, its concepts by difficulty, stage and lessons.
export async function library(fastify: FastifyInstance, userId: string): Promise<LearningLibrary> {
  const prisma = fastify.prisma as unknown as PrismaClient
  const [{ concepts, topics }, progress, lessons] = await Promise.all([
    loadConcepts(prisma, userId),
    prisma.techConceptProgress.findMany({ where: { userId } }),
    // The days ahead stay out until their day (Mel, 2026-10-05).
    prisma.techLesson.findMany({
      where: { userId, date: { lte: dayDate(parisDate(new Date())) } },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    }),
  ])
  const byConcept = new Map(progress.map((row) => [row.conceptId, row]))
  const summaries = new Map<string, TechLessonSummary[]>()
  for (const lesson of lessons) {
    const content = lesson.content as { en?: { title?: string }; conceptTitle?: string }
    const list = summaries.get(lesson.conceptId) ?? []
    list.push({
      id: lesson.id,
      conceptId: lesson.conceptId,
      conceptTitle: content.conceptTitle ?? lesson.conceptId,
      date: dayKey(lesson.date),
      level: lesson.level,
      readAt: lesson.readAt?.toISOString() ?? null,
      title: content.en?.title ?? '',
      familiarity: (lesson.familiarity as TechLessonSummary['familiarity']) ?? null,
    })
    summaries.set(lesson.conceptId, list)
  }
  const groups = [
    { id: NEXUS, title: 'NEXUS', month: null as string | null },
    ...topics.map((topic) => ({ id: topic.id, title: topic.title, month: topic.month as string | null })),
  ]
  const mastery = nexusMastery(progress)
  return {
    mastery: round2(mastery),
    unlocked: mastery >= UNLOCK_SHARE,
    topics: groups.map((group) => ({
      ...group,
      concepts: concepts
        .map((concept, index) => ({ concept, index }))
        .filter(({ concept }) => concept.topicId === group.id)
        .sort((a, b) => a.concept.level - b.concept.level || a.index - b.index)
        .map(({ concept }) => {
          const row = byConcept.get(concept.id)
          return {
            id: concept.id,
            title: concept.title,
            domain: concept.domain,
            level: concept.level,
            stage: (row?.stage as ConceptStage | undefined) ?? null,
            nextReviewAt: row?.nextReviewAt ? dayKey(row.nextReviewAt) : null,
            lessons: summaries.get(concept.id) ?? [],
          }
        }),
    })),
  }
}

export async function glossary(fastify: FastifyInstance): Promise<TechTermEntry[]> {
  const rows = await fastify.prisma.techTerm.findMany({ orderBy: { en: 'asc' } })
  return rows.map((row) => ({
    key: row.key,
    en: row.en,
    fr: row.fr,
    es: row.es,
    definitionEn: row.definitionEn,
    definitionFr: row.definitionFr,
  }))
}
