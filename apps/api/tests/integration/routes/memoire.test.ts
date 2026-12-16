import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'

loadRealEnv()

// Story 17.1 — Mémoire: tasks, places, facts, cards, AI activity log + undo.
describe('mémoire routes (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let otherId: string
  let token: string
  let otherToken: string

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

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    app = buildApp()
    await app.ready()
    const user = await app.prisma.user.create({
      data: { email: `test-memoire-${randomUUID()}@example.com`, passwordHash: 'x' },
    })
    const other = await app.prisma.user.create({
      data: { email: `test-memoire-o-${randomUUID()}@example.com`, passwordHash: 'x' },
    })
    userId = user.id
    otherId = other.id
    token = app.jwt.sign({ sub: userId, type: 'access' })
    otherToken = app.jwt.sign({ sub: otherId, type: 'access' })
  })

  afterAll(async () => {
    for (const id of [userId, otherId]) {
      await app.prisma.aiAction.deleteMany({ where: scopedTo(id) })
      await app.prisma.fact.deleteMany({ where: scopedTo(id) })
      await app.prisma.task.deleteMany({ where: scopedTo(id) })
      await app.prisma.card.deleteMany({ where: scopedTo(id) })
      await app.prisma.place.deleteMany({ where: scopedTo(id) })
      await app.prisma.person.deleteMany({ where: scopedTo(id) })
      await app.prisma.user.delete({ where: { id } })
    }
    await app.close()
  })

  describe('tasks', () => {
    it('lists open tasks by due date (undated last), checks one off and back', async () => {
      const later = (await call('POST', '/tasks', { title: 'Plus tard', dueDate: '2026-10-10' }))
        .body.data
      const undated = (await call('POST', '/tasks', { title: 'Sans date' })).body.data
      const soon = (
        await call('POST', '/tasks', {
          title: 'Envoyer le CV',
          dueDate: '2026-10-01',
          dueTime: '18:30',
        })
      ).body.data
      expect(soon).toMatchObject({
        dueDate: '2026-10-01',
        dueTime: '18:30',
        done: false,
        origin: 'user',
      })

      const open = (await call('GET', '/tasks')).body.data.map((t: { id: string }) => t.id)
      expect(open).toEqual([soon.id, later.id, undated.id])

      const done = await call('PUT', `/tasks/${soon.id}`, {
        title: 'Envoyer le CV',
        dueDate: '2026-10-01',
        dueTime: '18:30',
        done: true,
      })
      expect(done.body.data.done).toBe(true)
      expect(
        (await call('GET', '/tasks?status=done')).body.data.map((t: { id: string }) => t.id),
      ).toEqual([soon.id])

      const reopened = await call('PUT', `/tasks/${soon.id}`, {
        title: 'Envoyer le CV',
        done: false,
      })
      expect(reopened.body.data).toMatchObject({
        done: false,
        doneAt: null,
        dueDate: null,
        dueTime: null,
      })
    })

    it('refuses a time without a date, and hides tasks from another user', async () => {
      expect((await call('POST', '/tasks', { title: 'x', dueTime: '09:00' })).status).toBe(400)
      const mine = (await call('POST', '/tasks', { title: 'À moi' })).body.data
      expect((await call('PUT', `/tasks/${mine.id}`, { title: 'volé' }, otherToken)).status).toBe(
        404,
      )
      expect((await call('DELETE', `/tasks/${mine.id}`, undefined, otherToken)).status).toBe(404)
      expect((await call('GET', '/tasks', undefined, otherToken)).body.data).toEqual([])
      expect((await call('DELETE', `/tasks/${mine.id}`)).status).toBe(200)
    })
  })

  describe('places and facts', () => {
    it('attaches facts to a place, counts them, and deletes them with the place', async () => {
      const place = (
        await call('POST', '/places', { name: 'Café Central', address: '3 rue des Lilas' })
      ).body.data
      expect(place).toMatchObject({ name: 'Café Central', factCount: 0, note: null })
      await call('POST', '/facts', { placeId: place.id, text: 'Bon flat white' })
      expect((await call('GET', `/places/${place.id}`)).body.data.factCount).toBe(1)
      expect((await call('GET', `/facts?placeId=${place.id}`)).body.data[0].text).toBe(
        'Bon flat white',
      )

      expect((await call('DELETE', `/places/${place.id}`)).status).toBe(200)
      expect(await app.prisma.fact.count({ where: { placeId: place.id } })).toBe(0)
    })

    it("refuses a fact on someone else's person, or with two subjects", async () => {
      const theirs = await app.prisma.person.create({ data: { userId: otherId, name: 'Autre' } })
      expect((await call('POST', '/facts', { personId: theirs.id, text: 'x' })).status).toBe(404)
      expect((await call('GET', `/facts?personId=${theirs.id}`)).status).toBe(404)
      const place = (await call('POST', '/places', { name: 'Lieu' })).body.data
      expect(
        (await call('POST', '/facts', { personId: theirs.id, placeId: place.id, text: 'x' }))
          .status,
      ).toBe(400)
      expect((await call('GET', '/facts')).status).toBe(400)
    })

    it('keeps a birthday when an update does not send it, clears it on null', async () => {
      const person = (await call('POST', '/people', { name: 'Julie', birthday: '03-14' })).body.data
      expect(person.birthday).toBe('03-14')
      const renamed = await call('PUT', `/people/${person.id}`, { name: 'Julie M.' })
      expect(renamed.body.data.birthday).toBe('03-14')
      const cleared = await call('PUT', `/people/${person.id}`, {
        name: 'Julie M.',
        birthday: null,
      })
      expect(cleared.body.data.birthday).toBeNull()
      expect(
        (await call('PUT', `/people/${person.id}`, { name: 'J', birthday: '13-40' })).status,
      ).toBe(400)
    })
  })

  describe('cards', () => {
    it('filters by kind and context', async () => {
      await call('POST', '/cards', {
        kind: 'notion',
        title: 'Closures',
        body: 'Une fonction garde son scope.',
      })
      const stumble = (
        await call('POST', '/cards', {
          kind: 'stumble',
          title: 'useEffect en boucle',
          body: 'Dépendance objet recréée à chaque rendu.',
          problem: 'Boucle infinie',
          fix: 'useMemo sur l’objet',
          project: 'NEXUS',
          context: 'school',
        })
      ).body.data
      expect(stumble).toMatchObject({ kind: 'stumble', context: 'school', project: 'NEXUS' })
      const stumbles = (await call('GET', '/cards?kind=stumble')).body.data
      expect(stumbles.map((c: { id: string }) => c.id)).toEqual([stumble.id])
      expect((await call('GET', '/cards?context=work')).body.data).toEqual([])
      expect((await call('POST', '/cards', { kind: 'autre', title: 'x', body: 'y' })).status).toBe(
        400,
      )
    })
  })

  describe('AI activity log', () => {
    async function logged(
      entityType: string,
      entityId: string,
      sourceNoteId: string | null = null,
    ) {
      const { record } = await import('../../../src/services/ai-action-service.js')
      await record(app.prisma, {
        userId,
        sourceNoteId,
        action: 'create',
        entityType: entityType as 'task',
        entityId,
        summary: `Créé : ${entityType}`,
      })
      const list = (await call('GET', '/ai-actions')).body.data as Array<{
        id: string
        entityId: string
      }>
      return list.find((row) => row.entityId === entityId)!
    }

    it('undoes an AI-created task once; a second undo is refused', async () => {
      const note = await app.prisma.note.create({
        data: { userId, content: 'Rappelle-moi d’envoyer le CV avant vendredi' },
      })
      const task = await app.prisma.task.create({
        data: { userId, title: 'Envoyer le CV', origin: 'ai', sourceNoteId: note.id },
      })
      const action = await logged('task', task.id, note.id)
      expect(action).toMatchObject({
        status: 'applied',
        sourceNoteExcerpt: 'Rappelle-moi d’envoyer le CV avant vendredi',
      })

      const undone = await call('POST', `/ai-actions/${action.id}/undo`)
      expect(undone.body.data).toMatchObject({ status: 'undone' })
      expect(await app.prisma.task.count({ where: { id: task.id } })).toBe(0)
      expect((await call('POST', `/ai-actions/${action.id}/undo`)).status).toBe(409)
      expect(
        (await call('POST', `/ai-actions/${action.id}/undo`, undefined, otherToken)).status,
      ).toBe(404)
      await app.prisma.note.delete({ where: { id: note.id } })
    })

    it('undoing an AI-created person removes its facts and marks their log rows undone', async () => {
      const person = await app.prisma.person.create({ data: { userId, name: 'Noah' } })
      const fact = await app.prisma.fact.create({
        data: { userId, personId: person.id, text: 'Part à Lyon', origin: 'ai' },
      })
      const personAction = await logged('person', person.id)
      const factAction = await logged('fact', fact.id)

      await call('POST', `/ai-actions/${personAction.id}/undo`)
      expect(await app.prisma.person.count({ where: { id: person.id } })).toBe(0)
      expect(await app.prisma.fact.count({ where: { id: fact.id } })).toBe(0)
      const list = (await call('GET', '/ai-actions')).body.data as Array<{
        id: string
        status: string
      }>
      expect(list.find((row) => row.id === factAction.id)?.status).toBe('undone')
    })

    it('restores the previous birthday when undoing set_birthday', async () => {
      const person = await app.prisma.person.create({
        data: { userId, name: 'Léa', birthday: '01-02' },
      })
      await app.prisma.person.update({ where: { id: person.id }, data: { birthday: '05-06' } })
      const { record } = await import('../../../src/services/ai-action-service.js')
      await record(app.prisma, {
        userId,
        sourceNoteId: null,
        action: 'set_birthday',
        entityType: 'person',
        entityId: person.id,
        summary: 'Anniversaire de Léa : 6 mai',
        snapshot: { birthday: '01-02' },
      })
      const action = (
        (await call('GET', '/ai-actions')).body.data as Array<{
          id: string
          action: string
          entityId: string
        }>
      ).find((row) => row.action === 'set_birthday' && row.entityId === person.id)!
      await call('POST', `/ai-actions/${action.id}/undo`)
      expect((await app.prisma.person.findUnique({ where: { id: person.id } }))?.birthday).toBe(
        '01-02',
      )
    })
  })
})
