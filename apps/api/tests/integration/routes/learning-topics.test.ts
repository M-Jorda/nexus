import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'
import { parisDate } from '../../../src/lib/day-keys.js'

loadRealEnv()

// Gemini stands in by role.
const SUFFIX = randomUUID().slice(0, 8)
const generateJson = vi.fn(async (prompt: string, system: string) => {
  if (system.includes('curriculum designer')) {
    return {
      concepts: [
        { slug: 'packets', title: 'Packets', domain: 'Network', level: 2, requires: [], hook: 'Why split data?' },
        { slug: 'ip', title: 'IP addressing', domain: 'network', level: 1, requires: ['later-one', 'packets'], hook: 'Where is home?' },
        { slug: 'ip', title: 'Duplicate', domain: 'network', level: 1, requires: [], hook: 'dup' },
        { slug: 'tcp', title: 'TCP', domain: 'network', level: 2, requires: ['ip'], hook: 'Lost packets?' },
        { slug: 'dns', title: 'DNS', domain: 'network', level: 1, requires: [], hook: 'Names?' },
        { slug: 'http', title: 'HTTP', domain: 'network', level: 1, requires: ['tcp'], hook: 'Requests?' },
        { slug: 'tls', title: 'TLS', domain: 'security', level: 3, requires: ['tcp'], hook: 'Secrets?' },
      ],
    }
  }
  if (system.includes('navigate a codebase')) {
    return { paths: ['apps/api/src/app.ts', 'apps/api/src/does-not-exist.ts'] }
  }
  if (system.includes('lead engineer')) {
    return { answer: 'Routes are registered in `app.ts`.', sources: ['apps/api/src/app.ts', 'made/up.ts'] }
  }
  if (system.includes('interviewing a candidate')) {
    return {
      questions: Array.from({ length: 6 }, (_, i) => ({
        questionEn: `Q${i}`,
        questionFr: `FR Q${i}`,
        expectedEn: 'retry',
        expectedFr: 'retry',
      })),
    }
  }
  if (system.includes('examiner')) {
    const answers = JSON.parse(prompt.slice(prompt.indexOf('['))) as Array<{ id: string; answer: string }>
    return { grades: answers.map((a) => ({ id: a.id, correct: a.answer.includes('retry'), feedback: 'Detailed.' })) }
  }
  if (system.includes('translator')) {
    const english = JSON.parse(prompt.slice(prompt.indexOf('{'))) as { title: string; body: string; questions: object[] }
    return { title: `FR ${english.title}`, summary: 'Une définition.', body: english.body, questions: english.questions }
  }
  return {
    title: 'A lesson',
    summary: 'A definition.',
    body: `Text with [[a term|term ${SUFFIX}]].\n\n${'word '.repeat(760)}`,
    terms: [
      { key: `term ${SUFFIX}`, en: 'term', fr: 'terme', es: 'término', definitionEn: 'A word.', definitionFr: 'Un mot.' },
      { key: `b ${SUFFIX}`, en: 'b', fr: 'b', es: 'b', definitionEn: 'b', definitionFr: 'b' },
      { key: `c ${SUFFIX}`, en: 'c', fr: 'c', es: 'c', definitionEn: 'c', definitionFr: 'c' },
    ],
    questions: [
      { type: 'choice', question: 'Q1', choices: ['a', 'b', 'c', 'd'], answerIndex: 1 },
      { type: 'open', question: 'Why?', expected: 'Because retry.' },
    ],
  }
})
vi.mock('../../../src/services/ai/llm-chat-service.js', () => ({ generateJson, generateChatCompletion: vi.fn() }))

describe('Savoir: topics of the month, library, mastery (integration, real Postgres)', () => {
  let app: FastifyInstance
  let learning: typeof import('../../../src/services/tech-learning-service.js')
  let topics: typeof import('../../../src/services/tech-topics-service.js')
  let userId: string
  let token: string

  async function call(method: 'GET' | 'POST', url: string, payload?: unknown) {
    const res = await app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { authorization: `Bearer ${token}` },
      ...(payload !== undefined && { payload: payload as object }),
    })
    return { status: res.statusCode, body: res.json() }
  }

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    learning = await import('../../../src/services/tech-learning-service.js')
    topics = await import('../../../src/services/tech-topics-service.js')
    app = buildApp()
    await app.ready()
    userId = (await app.prisma.user.create({ data: { email: `test-savoir-${randomUUID()}@example.com`, passwordHash: 'x' } })).id
    token = app.jwt.sign({ sub: userId, type: 'access' })
  })

  afterAll(async () => {
    await app.prisma.card.deleteMany({ where: scopedTo(userId) })
    await app.prisma.techQuiz.deleteMany({ where: scopedTo(userId) })
    await app.prisma.techLesson.deleteMany({ where: scopedTo(userId) })
    await app.prisma.techConceptProgress.deleteMany({ where: scopedTo(userId) })
    await app.prisma.techTopic.deleteMany({ where: scopedTo(userId) })
    await app.prisma.user.deleteMany({ where: { id: userId } })
    await app.prisma.techTerm.deleteMany({ where: { key: { endsWith: SUFFIX } } })
    await app.close()
  })

  it('keeps the topics of the month locked until 75% of NEXUS is validated', async () => {
    const before = (await call('GET', '/learning/topics')).body.data
    expect(before).toMatchObject({ mastery: 0, unlocked: false, current: null })
    expect(before.suggestions.length).toBeGreaterThan(5)
    expect((await call('POST', '/learning/topics', { title: 'Networks' })).status).toBe(403)

    // 26 of the 34 NEXUS concepts validated: 0.76.
    const ids = topics.NEXUS_CONCEPTS.map((concept) => concept.id).slice(0, 26)
    await app.prisma.techConceptProgress.createMany({
      data: ids.map((conceptId) => ({ userId, conceptId, stage: 'validated', passes: 1 })),
    })
    expect((await call('GET', '/learning/topics')).body.data).toMatchObject({ unlocked: true })
  })

  it("writes this month's syllabus: earlier prerequisites only, no duplicate", async () => {
    const res = await call('POST', '/learning/topics', { title: 'Computer networks' })
    expect(res.status).toBe(200)
    expect((await call('POST', '/learning/topics', { title: 'Again' })).status).toBe(409)
    const month = res.body.data.month as string
    const topic = await app.prisma.techTopic.findUniqueOrThrow({ where: { userId_month: { userId, month } } })
    const concepts = topic.concepts as Array<{ id: string; requires: string[]; domain: string }>
    expect(concepts.map((concept) => concept.id)).toEqual(
      ['packets', 'ip', 'tcp', 'dns', 'http', 'tls'].map((slug) => `${month}:${slug}`),
    )
    // "later-one" was unknown: dropped; "packets" came before: kept.
    expect(concepts[1]!.requires).toEqual([`${month}:packets`])
    expect(concepts[0]!.domain).toBe('network')
    expect((await call('GET', '/learning/topics')).body.data.current).toMatchObject({ title: 'Computer networks' })
  })

  it("teaches this month's topic first, lowest difficulty first", async () => {
    // Paris's month, as the code (UTC's differs just after midnight on the 1st).
    const month = parisDate(new Date()).slice(0, 7)
    const picked = await learning.pickConcept(app.prisma as never, userId, parisDate(new Date()))
    // Level 1 before the level-2 "packets"; "ip" needs "packets" first.
    expect(picked).toMatchObject({ concept: { id: `${month}:dns`, topicTitle: 'Computer networks' }, level: 1 })
  })

  it('lists every topic in the library, concepts by difficulty', async () => {
    const lib = (await call('GET', '/learning/library')).body.data
    expect(lib.topics.map((topic: { title: string }) => topic.title)).toEqual(['NEXUS', 'Computer networks'])
    const levels = lib.topics[1].concepts.map((concept: { level: number }) => concept.level)
    expect(levels).toEqual([...levels].sort((a: number, b: number) => a - b))
    expect(lib.topics[0].concepts[0]).toMatchObject({ stage: 'validated' })
  })

  it("mixes older concepts into the monthly quiz, and files a topic's validated concept in the Vent", async () => {
    const prisma = app.prisma as never
    // Paris's month, as the code (UTC's differs just after midnight on the 1st).
    const month = parisDate(new Date()).slice(0, 7)
    // Tonight's lesson is on this month's topic (see above); moved to last
    // month and read, so the 1st's quiz asks it.
    expect(await learning.prepareLesson(prisma, new Date(), userId)).toBe('created')
    const lesson = await app.prisma.techLesson.findFirstOrThrow({ where: { userId } })
    expect(lesson.conceptId).toBe(`${month}:dns`)
    const lastMonth = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 2, 15))
    await app.prisma.techLesson.update({ where: { id: lesson.id }, data: { readAt: new Date(), date: lastMonth } })
    await app.prisma.techConceptProgress.create({ data: { userId, conceptId: lesson.conceptId } })
    const older = topics.NEXUS_CONCEPTS[0]!.id
    await app.prisma.techLesson.create({
      data: {
        userId,
        conceptId: older,
        level: 1,
        date: new Date('2026-01-10T00:00:00Z'),
        content: lesson.content as object,
      },
    })

    expect(await learning.prepareMonthlyQuiz(prisma, new Date(), userId, () => 0)).toBe('created')
    const quiz = (await call('GET', '/learning/quiz')).body.data
    expect(quiz.kind).toBe('monthly')
    const concepts = quiz.questions.map((question: { conceptId: string }) => question.conceptId)
    expect(concepts).toContain(lesson.conceptId)
    expect(concepts).toContain(older)

    const answers = quiz.questions.map((question: { id: string; type: string }) =>
      question.type === 'choice'
        ? { questionId: question.id, lang: 'en', choiceIndex: 1 }
        : { questionId: question.id, lang: 'en', text: 'Because retry.' },
    )
    expect((await call('POST', `/learning/quiz/${quiz.id}/answers`, { answers })).status).toBe(200)
    // The topic's concept, newly validated, lands in the Vent; the NEXUS one doesn't.
    const cards = await app.prisma.card.findMany({ where: { userId, source: { startsWith: 'Leçons ·' } } })
    expect(cards).toEqual([expect.objectContaining({ kind: 'notion', title: 'DNS', source: 'Leçons · Computer networks' })])
  })

  it('runs a mock interview: one at a time, graded in depth, no concept moved', async () => {
    const started = await call('POST', '/learning/interview')
    expect(started.status).toBe(200)
    expect(started.body.data).toMatchObject({ kind: 'interview' })
    expect(started.body.data.questions).toHaveLength(6)
    expect((await call('POST', '/learning/interview')).status).toBe(409)
    const before = await app.prisma.techConceptProgress.count({ where: { userId } })
    const answers = started.body.data.questions.map((question: { id: string }, i: number) => ({
      questionId: question.id,
      lang: 'fr',
      text: i === 0 ? 'retry' : 'no idea',
    }))
    const res = await call('POST', `/learning/quiz/${started.body.data.id}/answers`, { answers })
    expect(res.body.data.results.filter((result: { correct: boolean }) => result.correct)).toHaveLength(1)
    expect(await app.prisma.techConceptProgress.count({ where: { userId } })).toBe(before)
  })

  it('answers a question about NEXUS from real files only, and measures coverage', async () => {
    const answer = await call('POST', '/learning/ask', { question: 'Where are routes registered?', lang: 'en' })
    expect(answer.body.data).toEqual({ answer: 'Routes are registered in `app.ts`.', sources: ['apps/api/src/app.ts'] })
    expect((await call('POST', '/learning/ask', { question: '?', lang: 'en' })).status).toBe(400)

    const coverage = (await call('GET', '/learning/coverage')).body.data
    expect(coverage.share).toBeGreaterThan(0)
    expect(coverage.share).toBeLessThan(1)
    const api = coverage.areas.find((area: { area: string }) => area.area === 'apps/api')
    expect(api.covered).toBeGreaterThan(5)
    expect(api.uncovered.some((file: string) => file.endsWith('.test.ts'))).toBe(false)
  })
})
