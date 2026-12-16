import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'

loadRealEnv()

// Story 27.3 (apart from sync-generic.test.ts, whose requests reach the
// rate limit): the Vide's keeps and the monthly retreats.
describe('sync — La Voie local-first tables (integration, real Postgres)', () => {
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
    return {
      id: user.id,
      headers: { authorization: `Bearer ${app.jwt.sign({ sub: user.id, type: 'access' })}` },
    }
  }

  let clock = Date.parse('2026-09-30T10:00:00.000Z')
  function op(
    entityType: string,
    entityId: string,
    payload: Record<string, unknown>,
    { key = randomUUID(), operationType = 'create' }: { key?: string; operationType?: string } = {},
  ) {
    clock += 1000
    return {
      idempotencyKey: key,
      operationType,
      entityType,
      entityId,
      payload,
      clientTimestamp: new Date(clock).toISOString(),
    }
  }

  async function sync(headers: { authorization: string }, operations: unknown[]) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sync',
      headers,
      payload: { operations },
    })
    expect(res.statusCode).toBe(200)
    return res.json().data.results as Array<{
      idempotencyKey: string
      success: boolean
      error?: string
    }>
  }

  async function snapshot(headers: { authorization: string }, tables: string) {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/sync/snapshot?tables=${tables}`,
      headers,
    })
    return { status: res.statusCode, data: res.json().data }
  }

  const habit = { name: 'Lire', icon: '📖', colour: '#4F7FFA', frequency: 'daily' }

  it("27.3: keeping an item of the Vide's list twice is one keep; the retreats come in the snapshot", async () => {
    const { id: userId, headers } = await newUser()
    const habitId = randomUUID()
    await sync(headers, [op('habit', habitId, { ...habit, socle: true })])
    const missing = await sync(headers, [
      op('prune_keep', randomUUID(), {
        entityType: 'task',
        entityId: randomUUID(),
        until: '2026-12-01T00:00:00.000Z',
      }),
    ])
    expect(missing[0]).toMatchObject({ success: false, error: 'PARENT_NOT_FOUND' })
    await sync(headers, [
      op('prune_keep', randomUUID(), {
        entityType: 'socle',
        entityId: habitId,
        until: '2026-11-29T00:00:00.000Z',
      }),
    ])
    await sync(headers, [
      op('prune_keep', randomUUID(), {
        entityType: 'socle',
        entityId: habitId,
        until: '2027-01-15T00:00:00.000Z',
      }),
    ])
    await app.prisma.retreat.create({
      data: {
        userId,
        month: '2026-09',
        content: {
          title: 'Septembre',
          earth: 'e',
          water: 'w',
          fire: 'f',
          wind: 'v',
          void: 'o',
          letGo: 'l',
          intention: 'i',
          stats: {},
        },
      },
    })
    const read = await snapshot(headers, 'prune_keep,retreat')
    expect(read.data.prune_keep).toEqual([
      expect.objectContaining({
        entityType: 'socle',
        entityId: habitId,
        until: '2027-01-15T00:00:00.000Z',
      }),
    ])
    expect(read.data.retreat).toEqual([
      expect.objectContaining({ month: '2026-09', title: 'Septembre' }),
    ])
  })

  it("2026-10-04: the evening's felt energy — one per day, the last one kept", async () => {
    const { headers } = await newUser()
    const today = new Date().toISOString().slice(0, 10)
    const first = randomUUID()
    const second = randomUUID()
    expect(
      (
        await sync(headers, [op('energy_rating', first, { date: today, rating: 2, forecast: 3.5 })])
      )[0],
    ).toMatchObject({
      success: true,
    })
    // Rated again from another phone (another id): it replaces the first.
    await sync(headers, [op('energy_rating', second, { date: today, rating: 4, forecast: null })])
    const bad = await sync(headers, [op('energy_rating', randomUUID(), { date: today, rating: 7 })])
    expect(bad[0]!.success).toBe(false)
    const read = await snapshot(headers, 'energy_rating')
    expect(read.data.energy_rating).toEqual([
      expect.objectContaining({ id: second, date: today, rating: 4, forecast: null }),
    ])
  })
  it('31.1: the XP ledger — one row per action, another id replaces it, a delete removes it, the snapshot gives it all', async () => {
    const { headers } = await newUser()
    const gain = {
      day: '2026-11-02',
      ring: 'terre',
      source: 'workout',
      sourceId: randomUUID(),
      amount: 80,
      proof: 'measured',
      rulesVersion: 1,
      legacy: true,
    }
    const first = randomUUID()
    const second = randomUUID()
    expect((await sync(headers, [op('xp_event', first, gain)]))[0]).toMatchObject({ success: true })
    // The same action earned on another phone (another id): one row.
    expect((await sync(headers, [op('xp_event', second, { ...gain, amount: 40, proof: 'declared' })]))[0]).toMatchObject({
      success: true,
    })
    const other = { ...gain, sourceId: randomUUID(), day: '2026-01-05', ring: 'eau', source: 'lesson', amount: 25, legacy: false }
    const third = randomUUID()
    await sync(headers, [op('xp_event', third, other)])
    // A ring that does not exist is refused.
    const bad = await sync(headers, [op('xp_event', randomUUID(), { ...gain, sourceId: 'x', ring: 'ciel' })])
    expect(bad[0]!.success).toBe(false)

    const read = await snapshot(headers, 'xp_event')
    expect(read.data.xp_event).toHaveLength(2)
    expect(read.data.xp_event).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: second, day: '2026-11-02', ring: 'terre', amount: 40, proof: 'declared', legacy: true }),
        expect.objectContaining({ id: third, day: '2026-01-05', ring: 'eau', source: 'lesson', amount: 25 }),
      ]),
    )

    await sync(headers, [op('xp_event', second, {}, { operationType: 'delete' })])
    const after = await snapshot(headers, 'xp_event')
    expect(after.data.xp_event).toEqual([expect.objectContaining({ id: third })])
  })
  it('31.3: the streak bonus is stored with the event (0 when an older phone omits it) and a Repos mark carries no XP', async () => {
    const { headers } = await newUser()
    const gain = {
      day: '2026-12-08',
      ring: 'terre',
      source: 'workout',
      sourceId: randomUUID(),
      amount: 88,
      proof: 'declared',
      rulesVersion: 2,
      legacy: false,
    }
    const withBonus = randomUUID()
    const without = randomUUID()
    const rest = randomUUID()
    expect(
      (await sync(headers, [op('xp_event', withBonus, { ...gain, bonusPct: 10 })]))[0],
    ).toMatchObject({ success: true })
    expect(
      (
        await sync(headers, [
          op('xp_event', without, { ...gain, sourceId: randomUUID(), rulesVersion: 1, amount: 40 }),
        ])
      )[0],
    ).toMatchObject({ success: true })
    expect(
      (
        await sync(headers, [
          op('xp_event', rest, {
            ...gain,
            source: 'rest',
            sourceId: '2026-12-09',
            day: '2026-12-09',
            amount: 0,
          }),
        ])
      )[0],
    ).toMatchObject({ success: true })
    // A bonus over the cap of the rules is refused.
    expect(
      (
        await sync(headers, [
          op('xp_event', randomUUID(), { ...gain, sourceId: 'z', bonusPct: 500 }),
        ])
      )[0]!.success,
    ).toBe(false)
    const read = await snapshot(headers, 'xp_event')
    expect(read.data.xp_event).toHaveLength(3)
    expect(read.data.xp_event).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: withBonus, amount: 88, bonusPct: 10, rulesVersion: 2 }),
        expect.objectContaining({ id: without, amount: 40, bonusPct: 0, rulesVersion: 1 }),
        expect.objectContaining({ id: rest, source: 'rest', amount: 0, bonusPct: 0 }),
      ]),
    )
  })
  it('31.1: deleting an XP action by its key removes the row another phone wrote; an old client can send {}', async () => {
    const { headers } = await newUser()
    const gain = {
      day: '2026-11-03',
      ring: 'terre',
      source: 'habit',
      sourceId: randomUUID(),
      amount: 8,
      proof: 'declared',
      rulesVersion: 1,
      legacy: false,
    }
    const onServer = randomUUID()
    await sync(headers, [op('xp_event', onServer, gain)])
    // The other phone deletes the same action under its own id.
    const mine = randomUUID()
    const deleted = await sync(headers, [
      {
        ...op('xp_event', mine, { source: gain.source, sourceId: gain.sourceId }, { operationType: 'delete' }),
        // Made after the other phone's row was written.
        clientTimestamp: new Date(Date.now() + 60_000).toISOString(),
      },
    ])
    expect(deleted[0]).toMatchObject({ success: true })
    expect((await snapshot(headers, 'xp_event')).data.xp_event).toEqual([])
    // An old client sends nothing: the id alone, no error.
    await sync(headers, [op('xp_event', onServer, gain)])
    const old = await sync(headers, [op('xp_event', onServer, {}, { operationType: 'delete' })])
    expect(old[0]).toMatchObject({ success: true })
    expect((await snapshot(headers, 'xp_event')).data.xp_event).toEqual([])
    // A refused create leaves the existing row alone.
    const first = randomUUID()
    await sync(headers, [op('xp_event', first, gain)])
    const bad = await sync(headers, [op('xp_event', randomUUID(), { ...gain, amount: -5 })])
    expect(bad[0]!.success).toBe(false)
    expect((await snapshot(headers, 'xp_event')).data.xp_event).toEqual([expect.objectContaining({ id: first })])
  })
  it('31.1: an action ticked again keeps its new event when the old one is deleted in the same batch', async () => {
    const { headers } = await newUser()
    const gain = {
      day: '2026-11-04',
      ring: 'terre',
      source: 'habit',
      sourceId: randomUUID(),
      amount: 8,
      proof: 'declared',
      rulesVersion: 1,
      legacy: false,
    }
    const e1 = randomUUID()
    const e2 = randomUUID()
    await sync(headers, [op('xp_event', e1, gain)])
    // Unticked (E1 deleted, made at 10:00 on the phone), ticked again (E2): the
    // engine sends the create first, then the delete.
    const deleteE1 = {
      ...op('xp_event', e1, { source: gain.source, sourceId: gain.sourceId }, { operationType: 'delete' }),
      clientTimestamp: '2026-11-04T10:00:00.000Z',
    }
    const results = await sync(headers, [op('xp_event', e2, gain), deleteE1])
    expect(results.every((result) => result.success)).toBe(true)
    expect((await snapshot(headers, 'xp_event')).data.xp_event).toEqual([expect.objectContaining({ id: e2 })])
  })
  it('31.4: a granted quest bonus (XpEvent source quest) is never lowered by another id or a stale push', async () => {
    const { headers } = await newUser()
    const bonus = {
      day: '2026-12-14',
      ring: 'terre',
      source: 'quest',
      sourceId: '2026-12-07',
      amount: 120,
      proof: 'declared',
      rulesVersion: 2,
      legacy: false,
    }
    const first = randomUUID()
    await sync(headers, [op('xp_event', first, bonus)])
    // A smaller one, under another id and under the same id: ignored.
    await sync(headers, [op('xp_event', randomUUID(), { ...bonus, amount: 40 })])
    await sync(headers, [op('xp_event', first, { ...bonus, amount: 40 }, { operationType: 'update' })])
    expect((await snapshot(headers, 'xp_event')).data.xp_event).toEqual([
      expect.objectContaining({ id: first, amount: 120 }),
    ])
    // Another quest week, and a larger bonus, are accepted.
    await sync(headers, [op('xp_event', randomUUID(), { ...bonus, sourceId: '2026-12-14', amount: 40 })])
    await sync(headers, [op('xp_event', first, { ...bonus, amount: 120 }, { operationType: 'update' })])
    expect((await snapshot(headers, 'xp_event')).data.xp_event).toHaveLength(2)
  })
  it('31.4: a weekly quest is one per Monday, keeps its goals as JSON, and a resolved one never goes back to open', async () => {
    const { headers } = await newUser()
    const goals = [
      { kind: 'sessions', target: 3, ring: 'terre' },
      { kind: 'habit', target: 5, ring: 'terre', ref: randomUUID() },
    ]
    const first = randomUUID()
    const open = { weekStart: '2026-12-07', goals, status: 'open', bonusXp: 0, resolvedAt: null }
    expect((await sync(headers, [op('weekly_quest', first, open)]))[0]).toMatchObject({ success: true })
    // Resolved on this phone: the same row, updated.
    const resolved = { ...open, status: 'done', bonusXp: 80, resolvedAt: '2026-12-14T08:00:00.000Z' }
    expect(
      (await sync(headers, [op('weekly_quest', first, resolved, { operationType: 'update' })]))[0],
    ).toMatchObject({ success: true })
    // Another phone accepted the same week under another id and is still open: ignored.
    const other = randomUUID()
    await sync(headers, [op('weekly_quest', other, open)])
    const read = await snapshot(headers, 'weekly_quest')
    expect(read.data.weekly_quest).toEqual([
      expect.objectContaining({ id: first, weekStart: '2026-12-07', status: 'done', bonusXp: 80, goals }),
    ])
    // Another phone's resolved copy with a lower bonus never replaces the larger one.
    await sync(headers, [op('weekly_quest', randomUUID(), { ...resolved, bonusXp: 40, status: 'failed' })])
    expect((await snapshot(headers, 'weekly_quest')).data.weekly_quest).toEqual([
      expect.objectContaining({ id: first, bonusXp: 80 }),
    ])
    // A resolved copy under a new id with at least as much replaces the first (one per week).
    const third = randomUUID()
    await sync(headers, [op('weekly_quest', third, { ...resolved, bonusXp: 120 })])
    expect((await snapshot(headers, 'weekly_quest')).data.weekly_quest).toEqual([
      expect.objectContaining({ id: third, status: 'done', bonusXp: 120 }),
    ])
    // Not a Monday, an unknown kind, no goal, a fourth goal: refused.
    for (const bad of [
      { ...open, weekStart: '2026-12-09' },
      { ...open, goals: [{ kind: 'calories', target: 3, ring: 'terre' }] },
      { ...open, goals: [] },
      { ...open, goals: [...goals, ...goals] },
      { ...open, status: 'won' },
    ]) {
      expect((await sync(headers, [op('weekly_quest', randomUUID(), bad)]))[0]!.success).toBe(false)
    }
    // Deleting it works and is owner-checked.
    await sync(headers, [op('weekly_quest', third, {}, { operationType: 'delete' })])
    expect((await snapshot(headers, 'weekly_quest')).data.weekly_quest).toEqual([])
    const stranger = await newUser()
    const mine = randomUUID()
    await sync(headers, [op('weekly_quest', mine, { ...open, weekStart: '2026-12-14' })])
    expect(
      (await sync(stranger.headers, [op('weekly_quest', mine, { ...open, weekStart: '2026-12-14' })]))[0]!.success,
    ).toBe(false)
  })
  it('31.5: a chapter is one per Monday, written once, and a stale or second-id replay never rewrites it', async () => {
    const { headers } = await newUser()
    const body = {
      weekStart: '2026-12-07',
      text: 'Cette semaine, le voyageur a marché dans La Lisière. Niveau 5. La route continue.',
      origin: 'template',
      regionId: 'lisiere',
      facts: { sessions: 3, level: 5 },
    }
    const first = randomUUID()
    expect((await sync(headers, [op('chapter', first, body)]))[0]).toMatchObject({ success: true })
    // The newer update of the same entity is applied, a stale (older clientTimestamp) replay is not.
    const newer = op('chapter', first, { ...body, regionId: 'collines' }, { operationType: 'update' })
    const older = {
      ...op('chapter', first, { ...body, regionId: 'seuil' }, { operationType: 'update' }),
      clientTimestamp: '2026-01-01T00:00:00.000Z',
    }
    await sync(headers, [newer])
    expect((await sync(headers, [older]))[0]).toMatchObject({ success: true })
    expect((await snapshot(headers, 'chapter')).data.chapter).toEqual([
      expect.objectContaining({ id: first, weekStart: '2026-12-07', regionId: 'collines', origin: 'template', facts: body.facts }),
    ])
    // Another phone wrote its own chapter for the same week: the first one stays.
    await sync(headers, [op('chapter', randomUUID(), { ...body, text: 'Un autre texte pour la même semaine, écrit ailleurs.' })])
    expect((await snapshot(headers, 'chapter')).data.chapter).toEqual([expect.objectContaining({ id: first, text: body.text })])
    // Another week is another chapter.
    await sync(headers, [op('chapter', randomUUID(), { ...body, weekStart: '2026-12-14' })])
    expect((await snapshot(headers, 'chapter')).data.chapter).toHaveLength(2)
    // Not a Monday, an unknown origin, an empty text: refused.
    for (const bad of [
      { ...body, weekStart: '2026-12-09' },
      { ...body, origin: 'claude' },
      { ...body, text: '   ' },
    ]) {
      expect((await sync(headers, [op('chapter', randomUUID(), bad)]))[0]!.success).toBe(false)
    }
    // Deleting works and is owner-checked.
    await sync(headers, [op('chapter', first, {}, { operationType: 'delete' })])
    expect((await snapshot(headers, 'chapter')).data.chapter).toHaveLength(1)
    const stranger = await newUser()
    const mine = randomUUID()
    await sync(headers, [op('chapter', mine, { ...body, weekStart: '2026-12-21' })])
    expect((await sync(stranger.headers, [op('chapter', mine, { ...body, weekStart: '2026-12-21' })]))[0]!.success).toBe(false)
  })
})
