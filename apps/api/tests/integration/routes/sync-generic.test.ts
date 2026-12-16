import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'

loadRealEnv()

// Story 26.1: the local-first tables over POST /api/v1/sync (per-change keys,
// real deletes) and GET /api/v1/sync/snapshot.
describe('sync — local-first tables (integration, real Postgres)', () => {
  let app: FastifyInstance
  const userIds: string[] = []

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    app = buildApp()
    await app.ready()
  })

  afterAll(async () => {
    await app.prisma.syncOperation.deleteMany({ where: { userId: { in: userIds } } })
    await app.prisma.user.deleteMany({ where: { id: { in: userIds } } })
    await app.close()
  })

  async function newUser(): Promise<{ id: string; headers: { authorization: string } }> {
    const user = await app.prisma.user.create({
      data: { email: `test-sync-generic-${randomUUID()}@example.com`, passwordHash: 'unused' },
    })
    userIds.push(user.id)
    return { id: user.id, headers: { authorization: `Bearer ${app.jwt.sign({ sub: user.id, type: 'access' })}` } }
  }

  let clock = Date.parse('2026-09-30T10:00:00.000Z')
  function op(
    entityType: string,
    entityId: string,
    payload: Record<string, unknown>,
    { key = randomUUID(), operationType = 'create' }: { key?: string; operationType?: string } = {},
  ) {
    clock += 1000
    return { idempotencyKey: key, operationType, entityType, entityId, payload, clientTimestamp: new Date(clock).toISOString() }
  }

  async function sync(headers: { authorization: string }, operations: unknown[]) {
    const res = await app.inject({ method: 'POST', url: '/api/v1/sync', headers, payload: { operations } })
    expect(res.statusCode).toBe(200)
    return res.json().data.results as Array<{ idempotencyKey: string; success: boolean; error?: string }>
  }

  async function snapshot(headers: { authorization: string }, tables: string) {
    const res = await app.inject({ method: 'GET', url: `/api/v1/sync/snapshot?tables=${tables}`, headers })
    return { status: res.statusCode, data: res.json().data }
  }

  const habit = { name: 'Lire', icon: '📖', colour: '#4F7FFA', frequency: 'daily' }

  it("Mel, 2026-10-12: « Annuler » a deletion — a task, a fact and a note put back keep their note, origin and sort", async () => {
    const { id: userId, headers } = await newUser()
    const other = await newUser()
    const sorted = new Date('2026-10-11T08:00:00.000Z')
    const note = await app.prisma.note.create({ data: { userId, content: 'Appeler Inès demain', sortedAt: sorted } })
    const foreign = await app.prisma.note.create({ data: { userId: other.id, content: 'Pas à toi' } })
    const person = await app.prisma.person.create({ data: { userId, name: 'Inès' } })
    const [taskId, factId, strayId, noteId] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]
    await app.prisma.task.create({ data: { id: taskId, userId, title: 'Appeler Inès', origin: 'ai', sourceNoteId: note.id } })
    await app.prisma.fact.create({
      data: { id: factId, userId, personId: person.id, text: 'Part à Lyon', origin: 'ai', sourceNoteId: note.id },
    })
    // Deleted on the phone and sent…
    let results = await sync(headers, [
      op('task', taskId, {}, { operationType: 'delete' }),
      op('fact', factId, {}, { operationType: 'delete' }),
    ])
    expect(results.filter((r) => !r.success)).toEqual([])
    // …then put back by « Annuler »: the same ids, created again.
    results = await sync(headers, [
      op('task', taskId, { title: 'Appeler Inès', origin: 'ai', sourceNoteId: note.id }),
      op('fact', factId, { personId: person.id, text: 'Part à Lyon', origin: 'ai', sourceNoteId: note.id }),
      op('task', strayId, { title: 'Pas la sienne', sourceNoteId: foreign.id }),
      op('note', noteId, { content: 'Une note remise', sortedAt: sorted.toISOString() }),
    ])
    expect(results.filter((r) => !r.success)).toEqual([])
    expect(await app.prisma.task.findUnique({ where: { id: taskId } })).toMatchObject({
      origin: 'ai',
      sourceNoteId: note.id,
    })
    expect(await app.prisma.fact.findUnique({ where: { id: factId } })).toMatchObject({
      origin: 'ai',
      sourceNoteId: note.id,
      personId: person.id,
    })
    // Another account's note is never linked.
    expect((await app.prisma.task.findUnique({ where: { id: strayId } }))?.sourceNoteId).toBeNull()
    // Sorted already: not sorted again.
    expect((await app.prisma.note.findUnique({ where: { id: noteId } }))?.sortedAt?.toISOString()).toBe(sorted.toISOString())
  })

  it('AC2: a habit is created, updated and deleted by id, and read back in the snapshot', async () => {
    const { headers } = await newUser()
    const id = randomUUID()
    expect((await sync(headers, [op('habit', id, habit)]))[0]!.success).toBe(true)
    expect((await sync(headers, [op('habit', id, { ...habit, name: 'Lire 20 min', socle: true })]))[0]!.success).toBe(
      true,
    )

    const read = await snapshot(headers, 'habit')
    expect(read.status).toBe(200)
    expect(read.data.habit).toEqual([
      expect.objectContaining({ id, name: 'Lire 20 min', socle: true, socleRequired: true, archived: false }),
    ])

    expect((await sync(headers, [op('habit', id, {}, { operationType: 'delete' })]))[0]!.success).toBe(true)
    // Idempotent: deleting it again is still a success.
    expect((await sync(headers, [op('habit', id, {}, { operationType: 'delete' })]))[0]!.success).toBe(true)
    expect((await snapshot(headers, 'habit')).data.habit).toEqual([])
  })

  it("AC2: another user's habit is FORBIDDEN", async () => {
    const owner = await newUser()
    const intruder = await newUser()
    const id = randomUUID()
    await sync(owner.headers, [op('habit', id, habit)])
    const [result] = await sync(intruder.headers, [op('habit', id, { ...habit, name: 'Volé' })])
    expect(result).toMatchObject({ success: false, error: 'FORBIDDEN' })
  })

  it('AC2: a new user gets the default categories; a synced one keeps its id', async () => {
    const { headers } = await newUser()
    const defaults = (await snapshot(headers, 'event_category')).data.event_category as unknown[]
    expect(defaults.length).toBeGreaterThan(0)
    const id = randomUUID()
    const [result] = await sync(headers, [op('event_category', id, { name: 'Sport', color: '#22AA55', position: 9 })])
    expect(result!.success).toBe(true)
    const categories = (await snapshot(headers, 'event_category')).data.event_category as unknown[]
    expect(categories).toHaveLength(defaults.length + 1)
    expect(categories).toContainEqual({ id, name: 'Sport', color: '#22AA55', position: 9 })
  })

  it('AC2: a completion waits for its event (retried with the same key), then is deleted by its day', async () => {
    const { id: userId, headers } = await newUser()
    const eventId = randomUUID()
    const completionId = randomUUID()
    const completion = op('event_completion', completionId, { eventId, date: '2026-09-30' })

    expect((await sync(headers, [completion]))[0]).toMatchObject({ success: false, error: 'PARENT_NOT_FOUND' })
    await app.prisma.event.create({
      data: { id: eventId, userId, title: 'Rendre le dossier', date: new Date('2026-09-30T00:00:00.000Z'), kind: 'task' },
    })
    // Same key: a recorded failure is replayed, not answered from the ledger.
    expect((await sync(headers, [completion]))[0]!.success).toBe(true)
    expect((await snapshot(headers, 'event_completion')).data.event_completion).toEqual([
      expect.objectContaining({ id: completionId, eventId, date: '2026-09-30' }),
    ])

    // Unchecked under another id (e.g. a local row): matched by its day.
    const [removed] = await sync(headers, [
      op('event_completion', randomUUID(), { eventId, date: '2026-09-30' }, { operationType: 'delete' }),
    ])
    expect(removed!.success).toBe(true)
    expect((await snapshot(headers, 'event_completion')).data.event_completion).toEqual([])
  })

  it('AC2: habit logs of the last 400 days come in the snapshot', async () => {
    const { id: userId, headers } = await newUser()
    const habitId = randomUUID()
    await sync(headers, [op('habit', habitId, habit)])
    const today = new Date().toISOString().slice(0, 10)
    await app.prisma.habitLog.createMany({
      data: [
        { habitId, userId, date: new Date(`${today}T00:00:00.000Z`), completed: true },
        { habitId, userId, date: new Date('2020-01-01T00:00:00.000Z'), completed: true },
      ],
    })
    const logs = (await snapshot(headers, 'habit_log')).data.habit_log as Array<{ date: string }>
    expect(logs.map((log) => log.date)).toEqual([today])
  })

  const flour = { name: 'Farine', grams: 200, calories: 350, protein: 10, carbs: 72, fat: 1.5 }
  const egg = { name: 'Œuf', grams: 100, calories: 140, protein: 12.5, carbs: 0.7, fat: 9.6 }

  it('26.2: a recipe is one document — ingredients replaced, the later "last used" kept', async () => {
    const { headers } = await newUser()
    const id = randomUUID()
    // Relative to today: an unused recipe is purged after 10 days, and a date
    // written in full here expired on 2026-10-09.
    const recent = new Date(Date.now() - 86_400_000).toISOString()
    const older = new Date(Date.now() - 3 * 86_400_000).toISOString()
    await sync(headers, [op('recipe', id, { name: 'Crêpes', portions: 4, ingredients: [flour, egg], lastUsedAt: recent })])
    // An older push (queued earlier) must not move "last used" back.
    const [edited] = await sync(headers, [
      op('recipe', id, { name: 'Crêpes', portions: 2, ingredients: [egg], lastUsedAt: older }),
    ])
    expect(edited!.success).toBe(true)
    const [recipe] = (await snapshot(headers, 'recipe')).data.recipe as Array<Record<string, unknown>>
    expect(recipe).toMatchObject({ id, portions: 2, lastUsedAt: recent, ingredients: [egg] })

    await sync(headers, [op('recipe', id, {}, { operationType: 'delete' })])
    expect((await snapshot(headers, 'recipe')).data.recipe).toEqual([])
  })

  it('26.2: the phone may only discard an AI recipe draft', async () => {
    const { id: userId, headers } = await newUser()
    const draft = await app.prisma.recipeDraft.create({
      data: { userId, name: 'Soupe', portions: 2, ingredients: [] },
    })
    const [created] = await sync(headers, [op('recipe_draft', randomUUID(), { name: 'Faux' })])
    expect(created).toMatchObject({ success: false, error: 'FORBIDDEN' })
    expect((await snapshot(headers, 'recipe_draft')).data.recipe_draft).toHaveLength(1)
    expect((await sync(headers, [op('recipe_draft', draft.id, {}, { operationType: 'delete' })]))[0]!.success).toBe(true)
    expect((await snapshot(headers, 'recipe_draft')).data.recipe_draft).toEqual([])
  })

  it('26.2: a favorite food is one per name, removed by its name too', async () => {
    const { headers } = await newUser()
    const food = { name: 'Skyr', calories: 60, protein: 10, carbs: 4, fat: 0.2, source: 'openfoodfacts' }
    const first = randomUUID()
    await sync(headers, [op('favorite_food', first, food)])
    // The same food saved again under another id (another device): no duplicate.
    await sync(headers, [op('favorite_food', randomUUID(), { ...food, protein: 11 })])
    const favorites = (await snapshot(headers, 'favorite_food')).data.favorite_food as Array<Record<string, unknown>>
    expect(favorites).toEqual([expect.objectContaining({ id: first, name: 'Skyr', protein: 11 })])

    await sync(headers, [op('favorite_food', randomUUID(), food, { operationType: 'delete' })])
    expect((await snapshot(headers, 'favorite_food')).data.favorite_food).toEqual([])
  })

  it('26.3: a task keeps its first doneAt when checked again; an unknown battle is unlinked', async () => {
    const { headers } = await newUser()
    const id = randomUUID()
    await sync(headers, [op('task', id, { title: 'Appeler le garage', dueDate: '2026-10-01', done: true })])
    const [first] = (await snapshot(headers, 'task')).data.task as Array<{ doneAt: string }>
    const [again] = await sync(headers, [
      op('task', id, { title: 'Appeler le garage', dueDate: '2026-10-01', done: true, battleId: randomUUID() }),
    ])
    expect(again!.success).toBe(true)
    const [task] = (await snapshot(headers, 'task')).data.task as Array<Record<string, unknown>>
    expect(task).toMatchObject({ id, done: true, doneAt: first!.doneAt, battleId: null })
  })

  it("the examen's plan: a line said not done keeps 'missed'; a phone that sends no origin keeps it (2026-10-10)", async () => {
    const { headers } = await newUser()
    const id = randomUUID()
    const line = { title: 'Faire les courses', dueDate: '2026-10-11' }
    // One batch, as the phone sends them (the route is rate-limited).
    const results = await sync(headers, [
      op('task', id, { ...line, origin: 'plan' }),
      op('task', id, { ...line, origin: 'missed' }),
      op('task', id, line),
      op('task', id, { ...line, origin: 'nimporte' }),
    ])
    expect(results.map((result) => result!.success)).toEqual([true, true, true, false])
    const [task] = (await snapshot(headers, 'task')).data.task as Array<Record<string, unknown>>
    expect(task).toMatchObject({ id, origin: 'missed', done: false })
  })

  it('26.3: a fact waits for its place; deleting the place takes its facts', async () => {
    const { headers } = await newUser()
    const placeId = randomUUID()
    const fact = op('fact', randomUUID(), { placeId, text: 'Code du portail : 1234' })
    expect((await sync(headers, [fact]))[0]).toMatchObject({ success: false, error: 'PARENT_NOT_FOUND' })
    const results = await sync(headers, [op('place', placeId, { name: 'Garage' }), fact])
    expect(results.map((result) => result.success)).toEqual([true, true])
    expect((await snapshot(headers, 'fact')).data.fact).toHaveLength(1)

    await sync(headers, [op('place', placeId, {}, { operationType: 'delete' })])
    const after = await snapshot(headers, 'place,fact')
    expect(after.data.place).toEqual([])
    expect(after.data.fact).toEqual([])
  })

  it("26.3: editing a card on the phone keeps the socle the AI linked it to", async () => {
    const { id: userId, headers } = await newUser()
    const habitId = randomUUID()
    await sync(headers, [op('habit', habitId, habit)])
    const card = await app.prisma.card.create({
      data: { userId, kind: 'notion', title: 'Gambit dame', body: 'd4 d5 c4', habitId },
    })
    const [edited] = await sync(headers, [op('card', card.id, { kind: 'notion', title: 'Gambit dame', body: 'd4 d5 c4 e6' })])
    expect(edited!.success).toBe(true)
    const [read] = (await snapshot(headers, 'card')).data.card as Array<Record<string, unknown>>
    expect(read).toMatchObject({ id: card.id, body: 'd4 d5 c4 e6', habitId })
  })

  it('26.4: an interview waits for its application, then moves it to "interview"', async () => {
    const { headers } = await newUser()
    const applicationId = randomUUID()
    const interview = op('job_interview', randomUUID(), { applicationId, date: '2026-10-02', notes: 'Visio' })
    expect((await sync(headers, [interview]))[0]).toMatchObject({ success: false, error: 'PARENT_NOT_FOUND' })
    const results = await sync(headers, [
      op('job_application', applicationId, { company: 'Acme', status: 'applied', appliedAt: '2026-09-28' }),
      interview,
    ])
    expect(results.map((result) => result.success)).toEqual([true, true])
    const read = await snapshot(headers, 'job_application,job_interview')
    expect(read.data.job_application).toEqual([expect.objectContaining({ id: applicationId, status: 'interview' })])
    expect(read.data.job_interview).toEqual([expect.objectContaining({ applicationId, date: '2026-10-02' })])
  })

  it('26.4: a battle keeps the day it was first finished', async () => {
    const { headers } = await newUser()
    const id = randomUUID()
    const battle = { title: 'Finir le projet', deadline: '2026-10-31' }
    await sync(headers, [op('battle', id, { ...battle, status: 'active' })])
    await sync(headers, [op('battle', id, { ...battle, status: 'won', finishedAt: '2026-10-20T10:00:00.000Z' })])
    await sync(headers, [op('battle', id, { ...battle, status: 'won', finishedAt: '2026-10-25T10:00:00.000Z' })])
    const [read] = (await snapshot(headers, 'battle')).data.battle as Array<Record<string, unknown>>
    expect(read).toMatchObject({ id, status: 'won', finishedAt: '2026-10-20T10:00:00.000Z' })
  })

  it('26.4: an examen waits for its note, one per day; a learning is filed when its note arrives', async () => {
    const { id: userId, headers } = await newUser()
    const noteId = randomUUID()
    const examen = op('examen_log', randomUUID(), { date: '2026-09-30', noteId })
    const habitId = randomUUID()
    await sync(headers, [op('habit', habitId, { ...habit, socle: true })])
    const learning = op('practice_learning', randomUUID(), { habitId, noteId })
    expect((await sync(headers, [examen, learning])).map((result) => result.error)).toEqual([
      'PARENT_NOT_FOUND',
      'PARENT_NOT_FOUND',
    ])
    await app.prisma.note.create({ data: { id: noteId, userId, content: 'Aujourd’hui j’ai appris le fianchetto' } })
    expect((await sync(headers, [examen, learning])).map((result) => result.success)).toEqual([true, true])
    // A second examen the same day replaces the first one's note.
    const otherNote = randomUUID()
    await app.prisma.note.create({ data: { id: otherNote, userId, content: 'Examen, version 2' } })
    await sync(headers, [op('examen_log', randomUUID(), { date: '2026-09-30', noteId: otherNote })])
    expect((await snapshot(headers, 'examen_log')).data.examen_log).toEqual([
      expect.objectContaining({ date: '2026-09-30', noteId: otherNote }),
    ])
    // The note isn't sorted yet: the learning waits for the sort.
    expect(await app.prisma.pendingLearning.findUnique({ where: { noteId } })).toMatchObject({ habitId })
    expect((await snapshot(headers, 'practice_learning')).data.practice_learning).toEqual([])
  })

  it('26.4: a card in the snapshot carries the application it was met at', async () => {
    const { id: userId, headers } = await newUser()
    const applicationId = randomUUID()
    await sync(headers, [op('job_application', applicationId, { company: 'Acme', status: 'applied' })])
    await app.prisma.card.create({ data: { userId, kind: 'notion', title: 'CAP', body: 'Théorème', applicationId } })
    const [card] = (await snapshot(headers, 'card')).data.card as Array<Record<string, unknown>>
    expect(card).toMatchObject({ applicationId })
  })

  it('26.4: a learning whose note is already sorted links its card at once', async () => {
    const { id: userId, headers } = await newUser()
    const habitId = randomUUID()
    await sync(headers, [op('habit', habitId, { ...habit, socle: true })])
    const noteId = randomUUID()
    await app.prisma.note.create({ data: { id: noteId, userId, content: 'Le fianchetto protège le roi.', sortedAt: new Date() } })
    const [result] = await sync(headers, [op('practice_learning', randomUUID(), { habitId, noteId })])
    expect(result!.success).toBe(true)
    expect(await app.prisma.card.findFirst({ where: { userId, sourceNoteId: noteId } })).toMatchObject({ habitId })
  })

  it('26.5: a lesson read offline records its first read and moves its concept on', async () => {
    const { id: userId, headers } = await newUser()
    const lesson = await app.prisma.techLesson.create({
      data: { userId, conceptId: 'closures', level: 2, date: new Date('2026-09-29T00:00:00.000Z'), content: {} },
    })
    expect((await sync(headers, [op('lesson_read', randomUUID(), { lessonId: lesson.id })]))[0]!.success).toBe(true)
    const first = await app.prisma.techLesson.findUniqueOrThrow({ where: { id: lesson.id } })
    expect(first.readAt).not.toBeNull()
    await sync(headers, [op('lesson_read', randomUUID(), { lessonId: lesson.id })])
    const again = await app.prisma.techLesson.findUniqueOrThrow({ where: { id: lesson.id } })
    expect(again.readAt).toEqual(first.readAt)
    expect(
      await app.prisma.techConceptProgress.findUnique({ where: { userId_conceptId: { userId, conceptId: 'closures' } } }),
    ).toMatchObject({ level: 2 })
    // Someone else's lesson: nothing happens, and no error loops.
    const intruder = await newUser()
    expect((await sync(intruder.headers, [op('lesson_read', randomUUID(), { lessonId: lesson.id })]))[0]!.success).toBe(true)
  })

  it('2026-09-30: the evening tag moves the concept, and "known" queues the next lesson', async () => {
    const { id: userId, headers } = await newUser()
    const date = new Date('2026-09-29T00:00:00.000Z')
    const lesson = await app.prisma.techLesson.create({ data: { userId, conceptId: 'closures', level: 1, date, content: {} } })
    const [result] = await sync(headers, [
      op('lesson_read', randomUUID(), { lessonId: lesson.id, familiarity: 'new', eveningRight: 1, eveningTotal: 2 }),
    ])
    expect(result!.success).toBe(true)
    expect(await app.prisma.techLesson.findUniqueOrThrow({ where: { id: lesson.id } })).toMatchObject({
      familiarity: 'new',
      eveningRight: 1,
      eveningTotal: 2,
    })
    const progress = () =>
      app.prisma.techConceptProgress.findUniqueOrThrow({ where: { userId_conceptId: { userId, conceptId: 'closures' } } })
    expect((await progress()).stage).toBe('learning')
    expect((await progress()).nextReviewAt).not.toBeNull()

    const { maintenanceQueue } = await import('../../../src/workers/queue-registry.js')
    await sync(headers, [op('lesson_read', randomUUID(), { lessonId: lesson.id, familiarity: 'known' })])
    expect((await progress()).stage).toBe('acquired')
    const job = await maintenanceQueue.getJob(`learning-lesson-after-${lesson.id}`)
    expect(job?.data).toEqual({ userId, after: lesson.id })
    await job?.remove()

    // A later lesson already there: the tagged one isn't replaced twice.
    await app.prisma.techLesson.create({ data: { userId, conceptId: 'monorepo-pnpm', level: 1, date, content: {} } })
    const { prepareLesson } = await import('../../../src/services/tech-learning-service.js')
    expect(await prepareLesson(app.prisma as never, new Date(), userId, lesson.id)).toBe('exists')
  })

  it("2026-09-30: Sunday's quiz leaves out a lesson tagged known, keeps the untagged one", async () => {
    const { id: userId } = await newUser()
    const { prepareWeeklyQuiz } = await import('../../../src/services/tech-learning-service.js')
    const question = (id: string) => ({
      id: randomUUID(),
      type: 'choice',
      answerIndex: 0,
      en: { question: id, choices: ['a', 'b', 'c', 'd'] },
      fr: { question: id, choices: ['a', 'b', 'c', 'd'] },
    })
    const lesson = (conceptId: string, familiarity: string | null) =>
      app.prisma.techLesson.create({
        data: {
          userId,
          conceptId,
          level: 1,
          date: new Date('2026-09-29T00:00:00.000Z'),
          readAt: new Date(),
          familiarity,
          content: { en: { title: conceptId, body: '' }, fr: { title: conceptId, body: '' }, terms: [], questions: [question(conceptId)] },
        },
      })
    await lesson('monorepo-pnpm', 'known')
    await lesson('validation-zod', null)
    expect(await prepareWeeklyQuiz(app.prisma as never, new Date('2026-10-04T18:00:00Z'), userId)).toBe('created')
    const quiz = await app.prisma.techQuiz.findFirstOrThrow({ where: { userId } })
    expect((quiz.questions as Array<{ conceptId: string }>).map((q) => q.conceptId)).toEqual(['validation-zod'])
  })

  it('2026-09-30: a concept tagged "not at all" comes back at its level when due, once', async () => {
    const { id: userId } = await newUser()
    const { pickConcept } = await import('../../../src/services/tech-learning-service.js')
    const today = '2026-10-10'
    await app.prisma.techLesson.create({
      data: { userId, conceptId: 'validation-zod', level: 2, date: new Date('2026-10-01T00:00:00.000Z'), content: {} },
    })
    await app.prisma.techConceptProgress.create({
      data: { userId, conceptId: 'validation-zod', stage: 'learning', level: 2, nextReviewAt: new Date('2026-10-04T00:00:00.000Z') },
    })
    expect(await pickConcept(app.prisma as never, userId, today)).toMatchObject({ concept: { id: 'validation-zod' }, level: 2 })
    // Taught again since it fell due: not every day until it is tagged.
    await app.prisma.techLesson.create({
      data: { userId, conceptId: 'validation-zod', level: 2, date: new Date('2026-10-09T00:00:00.000Z'), content: {} },
    })
    expect((await pickConcept(app.prisma as never, userId, today))?.concept.id).not.toBe('validation-zod')
  })

  it("26.6: a person's birthday syncs, and is kept when a later push leaves it out", async () => {
    const { headers } = await newUser()
    const id = randomUUID()
    await sync(headers, [op('person', id, { name: 'Camille', links: [], birthday: '11-16' })])
    await sync(headers, [op('person', id, { name: 'Camille M.', links: [] })])
    const [person] = (await snapshot(headers, 'person')).data.person as Array<Record<string, unknown>>
    expect(person).toMatchObject({ id, name: 'Camille M.', birthday: '11-16' })
  })

  it('26.6: a mention waits for its note; the same link twice is a no-op; deleting the person takes it', async () => {
    const { id: userId, headers } = await newUser()
    const personId = randomUUID()
    const noteId = randomUUID()
    await sync(headers, [op('person', personId, { name: 'Nastya', links: [] })])
    const mention = op('mention', randomUUID(), { personId, entryType: 'note', entryId: noteId })
    expect((await sync(headers, [mention]))[0]).toMatchObject({ success: false, error: 'PARENT_NOT_FOUND' })
    await app.prisma.note.create({ data: { id: noteId, userId, content: 'Café avec Nastya' } })
    const twin = op('mention', randomUUID(), { personId, entryType: 'note', entryId: noteId })
    expect((await sync(headers, [mention, twin])).map((result) => result.success)).toEqual([true, true])
    expect((await snapshot(headers, 'mention')).data.mention).toHaveLength(1)

    await sync(headers, [op('person', personId, {}, { operationType: 'delete' })])
    const after = await snapshot(headers, 'person,mention')
    expect(after.data.person).toEqual([])
    expect(after.data.mention).toEqual([])
  })

  it("26.6: deleting the scale's weigh-in hides it; a manual one is deleted", async () => {
    const { id: userId, headers } = await newUser()
    const scale = await app.prisma.weightLog.create({
      data: { userId, date: new Date('2026-09-29T00:00:00.000Z'), weightKg: 80.2, source: 'healthconnect' },
    })
    const manual = randomUUID()
    await sync(headers, [op('weight_log', manual, { date: '2026-09-30', weightKg: 79.9 })])
    expect((await snapshot(headers, 'weight_log')).data.weight_log).toHaveLength(2)
    await sync(headers, [
      op('weight_log', scale.id, {}, { operationType: 'delete' }),
      op('weight_log', manual, {}, { operationType: 'delete' }),
    ])
    expect((await snapshot(headers, 'weight_log')).data.weight_log).toEqual([])
    expect(await app.prisma.weightLog.findUnique({ where: { id: scale.id } })).toMatchObject({ source: 'dismissed' })
    expect(await app.prisma.weightLog.findUnique({ where: { id: manual } })).toBeNull()
  })

  it('26.6: a note is created, edited and deleted through the sync; not by someone else', async () => {
    const { headers } = await newUser()
    const id = randomUUID()
    await sync(headers, [op('note', id, { content: 'Première idée' })])
    await sync(headers, [op('note', id, { content: 'Première idée, précisée' })])
    const [note] = (await snapshot(headers, 'note')).data.note as Array<Record<string, unknown>>
    expect(note).toMatchObject({ id, content: 'Première idée, précisée', pendingTranscription: false })
    expect(note).not.toHaveProperty('embedding')

    const intruder = await newUser()
    const [refused] = await sync(intruder.headers, [op('note', id, {}, { operationType: 'delete' })])
    expect(refused).toMatchObject({ success: false, error: 'FORBIDDEN' })

    expect((await sync(headers, [op('note', id, {}, { operationType: 'delete' })]))[0]!.success).toBe(true)
    expect((await snapshot(headers, 'note')).data.note).toEqual([])
  })

  it('26.6: a dream is deleted through the sync', async () => {
    const { headers } = await newUser()
    const id = randomUUID()
    await sync(headers, [op('dream', id, { narrative: 'Je volais', emotions: ['joie'], symbols: [] })])
    expect((await snapshot(headers, 'dream')).data.dream).toEqual([
      expect.objectContaining({ id, narrative: 'Je volais', emotions: ['joie'] }),
    ])
    await sync(headers, [op('dream', id, {}, { operationType: 'delete' })])
    expect((await snapshot(headers, 'dream')).data.dream).toEqual([])
  })

  const meal = {
    date: '2026-09-30',
    mealType: 'lunch',
    food: 'Crêpes',
    calories: 420,
    protein: 14,
    carbs: 60,
    fat: 12,
    quantity: 2,
    unit: 'portions',
  }

  it('26.6: a meal is edited and deleted through the sync; the snapshot keeps 400 days', async () => {
    const { id: userId, headers } = await newUser()
    const id = randomUUID()
    await sync(headers, [op('meal_entry', id, meal)])
    await sync(headers, [op('meal_entry', id, { ...meal, quantity: 1, calories: 210 })])
    await app.prisma.mealEntry.create({
      data: { ...meal, userId, date: new Date('2020-01-01T00:00:00.000Z') },
    })
    const meals = (await snapshot(headers, 'meal_entry')).data.meal_entry as Array<Record<string, unknown>>
    expect(meals).toEqual([expect.objectContaining({ id, quantity: 1, calories: 210 })])
    await sync(headers, [op('meal_entry', id, {}, { operationType: 'delete' })])
    expect((await snapshot(headers, 'meal_entry')).data.meal_entry).toEqual([])
  })

  it('26.6: an event keeps going without a vanished domain, and takes its checks when deleted', async () => {
    const { headers } = await newUser()
    const id = randomUUID()
    const [created] = await sync(headers, [
      op('event', id, { title: 'Rendre le dossier', date: '2026-10-01', kind: 'task', categoryId: randomUUID() }),
    ])
    expect(created!.success).toBe(true)
    const [event] = (await snapshot(headers, 'event')).data.event as Array<Record<string, unknown>>
    expect(event).toMatchObject({ id, kind: 'task', categoryId: null })
    await sync(headers, [op('event_completion', randomUUID(), { eventId: id, date: '2026-10-01' })])
    await sync(headers, [op('event', id, {}, { operationType: 'delete' })])
    const after = await snapshot(headers, 'event,event_completion')
    expect(after.data.event).toEqual([])
    expect(after.data.event_completion).toEqual([])
  })

  it('rejects an unknown snapshot table', async () => {
    const { headers } = await newUser()
    expect((await snapshot(headers, 'habit,passwords')).status).toBe(400)
  })
})
