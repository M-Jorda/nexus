import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { stat, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'
import { EXERCISE_PHOTOS_DIR } from '../../../src/routes/exercises/photos.js'

loadRealEnv()

// Story 30.4 — Mel's own photo of an exercise, copied to the PC.
describe('exercise photos (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let otherId: string
  let token: string
  let otherToken: string
  let exerciseId: string
  const files: string[] = []
  const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9])

  function multipart(fields: Record<string, string>, type: string) {
    const boundary = `----nexus${randomUUID()}`
    const parts = Object.entries(fields).map(
      ([name, value]) =>
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
    )
    const body = Buffer.concat([
      Buffer.from(parts.join('')),
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="photo"; filename="p.jpg"\r\nContent-Type: ${type}\r\n\r\n`,
      ),
      bytes,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ])
    return { body, contentType: `multipart/form-data; boundary=${boundary}` }
  }

  async function upload(fields: Record<string, string>, t = token, type = 'image/jpeg') {
    if (fields.id) files.push(`${fields.id}.jpg`)
    const { body, contentType } = multipart(fields, type)
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/exercises/photos',
      headers: { authorization: `Bearer ${t}`, 'content-type': contentType },
      payload: body,
    })
    return { status: res.statusCode, body: res.json() }
  }

  const call = (method: 'GET' | 'DELETE', url: string, t = token) =>
    app.inject({
      method,
      url: `/api/v1/exercises${url}`,
      headers: { authorization: `Bearer ${t}` },
    })

  const kept = (id: string) =>
    stat(join(EXERCISE_PHOTOS_DIR, `${id}.jpg`)).then(
      () => true,
      () => false,
    )

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    app = buildApp()
    await app.ready()
    userId = (
      await app.prisma.user.create({
        data: { email: `test-expho-${randomUUID()}@example.com`, passwordHash: 'x' },
      })
    ).id
    otherId = (
      await app.prisma.user.create({
        data: { email: `test-expho-o-${randomUUID()}@example.com`, passwordHash: 'x' },
      })
    ).id
    token = app.jwt.sign({ sub: userId, type: 'access' })
    otherToken = app.jwt.sign({ sub: otherId, type: 'access' })
    exerciseId = (
      await app.prisma.exercise.create({
        data: { userId, name: 'Front lever', nameKey: 'front lever', trackingType: 'BODYWEIGHT_REPS' },
      })
    ).id
  })

  afterAll(async () => {
    for (const name of files) {
      await unlink(join(EXERCISE_PHOTOS_DIR, name)).catch(() => undefined)
    }
    for (const id of [userId, otherId]) {
      await app.prisma.exercisePhoto.deleteMany({ where: scopedTo(id) })
      await app.prisma.exercise.deleteMany({ where: scopedTo(id) })
      await app.prisma.user.delete({ where: { id } })
    }
    await app.close()
  })

  it('keeps a photo once, serves it to its owner only, and deletes it', async () => {
    const id = randomUUID()
    const first = await upload({ id, exerciseId })
    expect(first.status).toBe(200)
    expect(first.body.data).toMatchObject({ id, exerciseId })
    // A retry after a lost answer: the same photo, not a second one.
    expect((await upload({ id, exerciseId })).status).toBe(200)
    expect((await call('GET', '/photos')).json().data).toHaveLength(1)
    expect((await call('GET', '/photos', otherToken)).json().data).toHaveLength(0)

    const file = await call('GET', `/photos/${id}/file`)
    expect(file.statusCode).toBe(200)
    expect(file.headers['content-type']).toContain('image/jpeg')
    expect(file.rawPayload.equals(bytes)).toBe(true)

    // Someone else: neither the file, a hijack of the id, nor its deletion.
    expect((await call('GET', `/photos/${id}/file`, otherToken)).statusCode).toBe(404)
    expect((await upload({ id, exerciseId }, otherToken)).status).toBe(403)
    await call('DELETE', `/photos/${id}`, otherToken)
    expect(await app.prisma.exercisePhoto.count({ where: { id } })).toBe(1)

    expect((await call('DELETE', `/photos/${id}`)).statusCode).toBe(200)
    expect(await app.prisma.exercisePhoto.count({ where: { id } })).toBe(0)
    expect(await kept(id)).toBe(false)
    // Forgotten twice (a retry, or a photo that never arrived): still fine.
    expect((await call('DELETE', `/photos/${id}`)).statusCode).toBe(200)
  })

  it('keeps one photo per exercise: a new one replaces the old file', async () => {
    const old = randomUUID()
    const next = randomUUID()
    await upload({ id: old, exerciseId })
    expect((await upload({ id: next, exerciseId })).status).toBe(200)
    const list = (await call('GET', '/photos')).json().data
    expect(list.map((photo: { id: string }) => photo.id)).toEqual([next])
    expect(await kept(old)).toBe(false)
    expect(await kept(next)).toBe(true)
  })

  it('leaves no file behind when the database step fails', async () => {
    const id = randomUUID()
    const spy = vi.spyOn(app.prisma, '$transaction').mockRejectedValueOnce(new Error('db down'))
    expect((await upload({ id, exerciseId })).status).toBe(500)
    spy.mockRestore()
    expect(await kept(id)).toBe(false)
    expect(await app.prisma.exercisePhoto.count({ where: { id } })).toBe(0)
  })

  it('refuses another type, a bad field and an exercise that is not mine', async () => {
    expect((await upload({ id: randomUUID(), exerciseId }, token, 'text/plain')).status).toBe(400)
    expect((await upload({ id: randomUUID(), exerciseId: 'nope' })).status).toBe(400)
    const theirs = await upload({ id: randomUUID(), exerciseId }, otherToken)
    expect(theirs.status).toBe(404)
    expect(theirs.body.error.code).toBe('EXERCISE_NOT_FOUND')
    expect((await upload({ id: randomUUID(), exerciseId: randomUUID() })).status).toBe(404)
    expect(await app.prisma.exercisePhoto.count({ where: { userId: otherId } })).toBe(0)
  })
})
