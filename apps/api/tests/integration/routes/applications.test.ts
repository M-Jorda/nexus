import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'

loadRealEnv()

const generateJson = vi.fn()
vi.mock('../../../src/services/ai/llm-chat-service.js', () => ({
  generateJson,
  generateChatCompletion: vi.fn(),
}))

// Story 18.1 — applications and recipe drafts from dictation, and their routes.
describe('applications and recipe drafts (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let otherId: string
  let token: string
  let otherToken: string
  let sortNote: typeof import('../../../src/services/sort-service.js').sortNote
  // Reserved codes, far above CIQUAL's own, removed in afterAll.
  const CIQUAL_CODES = [990001, 990002]

  const auth = (t = token) => ({ authorization: `Bearer ${t}` })
  async function call(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: object,
    t = token,
  ) {
    const res = await app.inject({
      method,
      url: `/api/v1${url}`,
      headers: auth(t),
      ...(payload ? { payload } : {}),
    })
    return { status: res.statusCode, body: res.json() }
  }
  const note = (content: string) =>
    app.prisma.note.create({
      data: { userId, content, createdAt: new Date('2026-09-25T08:00:00Z') },
    })

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    ;({ sortNote } = await import('../../../src/services/sort-service.js'))
    app = buildApp()
    await app.ready()
    userId = (
      await app.prisma.user.create({
        data: { email: `test-apps-${randomUUID()}@example.com`, passwordHash: 'x' },
      })
    ).id
    otherId = (
      await app.prisma.user.create({
        data: { email: `test-apps-o-${randomUUID()}@example.com`, passwordHash: 'x' },
      })
    ).id
    token = app.jwt.sign({ sub: userId, type: 'access' })
    otherToken = app.jwt.sign({ sub: otherId, type: 'access' })
    await app.prisma.ciqualFood.createMany({
      data: [
        {
          code: CIQUAL_CODES[0]!,
          name: 'Zorblax de test, cru',
          nameKey: 'zorblax de test, cru',
          calories: 100,
          protein: 10,
          carbs: 5,
          fat: 2,
        },
        {
          code: CIQUAL_CODES[1]!,
          name: 'Zorblax de test, cuit',
          nameKey: 'zorblax de test, cuit',
          calories: 120,
          protein: 9,
          carbs: 6,
          fat: 3,
        },
      ],
      skipDuplicates: true,
    })
  })

  beforeEach(() => {
    generateJson.mockReset()
  })

  afterAll(async () => {
    await app.prisma.ciqualFood.deleteMany({ where: { code: { in: CIQUAL_CODES } } })
    for (const id of [userId, otherId]) {
      await app.prisma.aiAction.deleteMany({ where: scopedTo(id) })
      await app.prisma.card.deleteMany({ where: scopedTo(id) })
      await app.prisma.jobApplication.deleteMany({ where: scopedTo(id) })
      await app.prisma.recipeDraft.deleteMany({ where: scopedTo(id) })
      await app.prisma.recipe.deleteMany({ where: scopedTo(id) })
      await app.prisma.note.deleteMany({ where: scopedTo(id) })
      await app.prisma.user.delete({ where: { id } })
    }
    await app.close()
  })

  it('files an application, then updates the same one from a later dictation', async () => {
    const first = await note(
      "J'ai postulé chez Acme comme développeur. J'ai bloqué sur les closures.",
    )
    generateJson.mockResolvedValueOnce({
      applications: [
        {
          company: 'Acme',
          role: 'Développeur',
          status: 'applied',
          stumbledNotions: [{ title: 'Closures', body: 'Une fonction garde son scope.' }],
        },
      ],
    })
    expect(await sortNote(app.prisma, first.id)).toBe('sorted')

    const second = await note("Entretien chez ACMÉ jeudi, je l'ai passé.")
    generateJson.mockResolvedValueOnce({
      applications: [
        { company: 'ACMÉ', status: 'interview', interviewDate: '2026-10-01', stumbledNotions: [] },
      ],
    })
    expect(await sortNote(app.prisma, second.id)).toBe('sorted')

    const list = (await call('GET', '/applications')).body.data
    expect(list).toHaveLength(1)
    const acme = list[0]
    expect(acme).toMatchObject({
      company: 'Acme',
      role: 'Développeur',
      status: 'interview',
      origin: 'ai',
    })
    expect(acme.interviews.map((i: { date: string }) => i.date)).toEqual(['2026-10-01'])
    expect(acme.cards.map((c: { title: string }) => c.title)).toEqual(['Closures'])

    const summaries = (
      await app.prisma.aiAction.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } })
    ).map((a) => a.summary)
    expect(summaries).toEqual([
      'Candidature : Acme — Développeur',
      'Notion à revoir (Acme) : Closures',
      'Acme : entretien',
      'Entretien Acme : jeu. 1 oct.',
    ])

    // Undoing the status change restores "applied".
    const update = await app.prisma.aiAction.findFirstOrThrow({
      where: { userId, action: 'update_application' },
    })
    expect((await call('POST', `/ai-actions/${update.id}/undo`)).status).toBe(200)
    expect((await call('GET', `/applications/${acme.id}`)).body.data.status).toBe('applied')
  })

  it('manages applications and interviews by hand, scoped to their owner', async () => {
    const created = (
      await call('POST', '/applications', {
        company: 'Globex',
        status: 'applied',
        appliedAt: '2026-09-20',
      })
    ).body.data
    expect(created).toMatchObject({
      company: 'Globex',
      appliedAt: '2026-09-20',
      origin: 'user',
      interviews: [],
    })
    const withInterview = (
      await call('POST', `/applications/${created.id}/interviews`, {
        date: '2026-10-05',
        notes: 'RH',
      })
    ).body.data
    expect(withInterview.status).toBe('interview')
    expect(withInterview.interviews[0]).toMatchObject({ date: '2026-10-05', notes: 'RH' })

    expect((await call('GET', `/applications/${created.id}`, undefined, otherToken)).status).toBe(
      404,
    )
    expect(
      (
        await call(
          'PUT',
          `/applications/${created.id}`,
          { company: 'x', status: 'offer' },
          otherToken,
        )
      ).status,
    ).toBe(404)
    expect(
      (await call('POST', `/applications/${created.id}/interviews`, {}, otherToken)).status,
    ).toBe(404)
    expect((await call('POST', '/applications', { company: 'X', status: 'nope' })).status).toBe(400)

    const removed = await call(
      'DELETE',
      `/applications/${created.id}/interviews/${withInterview.interviews[0].id}`,
    )
    expect(removed.body.data.interviews).toEqual([])
    expect((await call('DELETE', `/applications/${created.id}`)).status).toBe(200)
  })

  it('turns a dictated recipe into a draft priced on CIQUAL, then into a recipe', async () => {
    const dictated = await note(
      'Ma recette de zorblax : 200 g de zorblax de test et une pincée de truc inconnu, pour 2.',
    )
    generateJson.mockResolvedValueOnce({
      recipes: [
        {
          name: 'Zorblax maison',
          portions: 2,
          ingredients: [
            { name: 'zorblax de test', grams: 200 },
            { name: 'ingrédient introuvable xyz', grams: 1 },
          ],
        },
      ],
    })
    expect(await sortNote(app.prisma, dictated.id)).toBe('sorted')

    const [draft] = (await call('GET', '/recipe-drafts')).body.data
    expect(draft).toMatchObject({
      name: 'Zorblax maison',
      portions: 2,
      origin: 'ai',
      sourceNoteId: dictated.id,
    })
    // The raw food ranks first; the unknown ingredient is flagged.
    expect(draft.ingredients[0]).toMatchObject({
      name: 'zorblax de test',
      grams: 200,
      match: { name: 'Zorblax de test, cru', calories: 100 },
    })
    expect(draft.ingredients[1].match).toBeNull()
    expect(await app.prisma.mealEntry.count({ where: { userId } })).toBe(0)

    expect((await call('POST', `/recipe-drafts/${draft.id}/save`, {}, otherToken)).status).toBe(400)
    const recipe = await call('POST', `/recipe-drafts/${draft.id}/save`, {
      name: 'Zorblax maison',
      portions: 2,
      ingredients: [
        { name: 'Zorblax de test, cru', grams: 200, calories: 100, protein: 10, carbs: 5, fat: 2 },
      ],
    })
    expect(recipe.status).toBe(200)
    expect(recipe.body.data.perPortion.calories).toBe(100)
    expect((await call('GET', '/recipe-drafts')).body.data).toEqual([])
  })
})
