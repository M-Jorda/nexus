import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'
import { PHOTOS_DIR } from '../../../src/routes/weight/photos.js'

loadRealEnv()

// Mel, 2026-10-04 — the waist with a weigh-in, and progress photos copied to
// the PC.
describe('weight waist and photos (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let otherId: string
  let token: string
  let otherToken: string
  const files: string[] = []

  function multipart(fields: Record<string, string>, bytes: Buffer, type = 'image/jpeg') {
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

  async function upload(fields: Record<string, string>, bytes: Buffer, t = token, type?: string) {
    const { body, contentType } = multipart(fields, bytes, type)
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/weight/photos',
      headers: { authorization: `Bearer ${t}`, 'content-type': contentType },
      payload: body,
    })
    return { status: res.statusCode, body: res.json() }
  }

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    app = buildApp()
    await app.ready()
    userId = (
      await app.prisma.user.create({
        data: { email: `test-photo-${randomUUID()}@example.com`, passwordHash: 'x' },
      })
    ).id
    otherId = (
      await app.prisma.user.create({
        data: { email: `test-photo-o-${randomUUID()}@example.com`, passwordHash: 'x' },
      })
    ).id
    token = app.jwt.sign({ sub: userId, type: 'access' })
    otherToken = app.jwt.sign({ sub: otherId, type: 'access' })
  })

  afterAll(async () => {
    for (const name of files) await unlink(join(PHOTOS_DIR, name)).catch(() => undefined)
    for (const id of [userId, otherId]) {
      await app.prisma.weightPhoto.deleteMany({ where: scopedTo(id) })
      await app.prisma.weightLog.deleteMany({ where: scopedTo(id) })
      await app.prisma.user.delete({ where: { id } })
    }
    await app.close()
  })

  it('keeps the waist with a weigh-in, and lets it be changed', async () => {
    const auth = { authorization: `Bearer ${token}` }
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/weight/log',
      headers: auth,
      payload: { date: '2026-10-04', weightKg: 80.1, waistCm: 92.5 },
    })
    expect(created.statusCode).toBe(200)
    const id = created.json().data.id
    expect(created.json().data.waistCm).toBe(92.5)
    const updated = await app.inject({
      method: 'PUT',
      url: `/api/v1/weight/${id}`,
      headers: auth,
      payload: { date: '2026-10-04', weightKg: 80, waistCm: 91 },
    })
    expect(updated.json().data).toMatchObject({ weightKg: 80, waistCm: 91 })
    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/weight/log',
      headers: auth,
      payload: { date: '2026-10-04', weightKg: 80, waistCm: 5 },
    })
    expect(bad.statusCode).toBe(400)
  })

  it('keeps a photo once, serves it to its owner only, and deletes it', async () => {
    const id = randomUUID()
    files.push(`${id}.jpg`)
    const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9])
    const first = await upload({ id, date: '2026-10-04' }, bytes)
    expect(first.status).toBe(200)
    expect(first.body.data).toMatchObject({ id, date: '2026-10-04', weightLogId: null })
    // A retry after a lost answer: the same photo, not a second one.
    expect((await upload({ id, date: '2026-10-04' }, bytes)).status).toBe(200)
    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/weight/photos',
      headers: { authorization: `Bearer ${token}` },
    })
    expect(list.json().data).toHaveLength(1)

    const file = await app.inject({
      method: 'GET',
      url: `/api/v1/weight/photos/${id}/file`,
      headers: { authorization: `Bearer ${token}` },
    })
    expect(file.statusCode).toBe(200)
    expect(file.headers['content-type']).toContain('image/jpeg')
    expect(file.rawPayload.equals(bytes)).toBe(true)

    // Someone else: neither the file nor a hijack of the id.
    const theirs = await app.inject({
      method: 'GET',
      url: `/api/v1/weight/photos/${id}/file`,
      headers: { authorization: `Bearer ${otherToken}` },
    })
    expect(theirs.statusCode).toBe(404)
    expect((await upload({ id, date: '2026-10-04' }, bytes, otherToken)).status).toBe(403)
    expect(
      (await upload({ id: randomUUID(), date: '2026-10-04' }, bytes, token, 'text/plain')).status,
    ).toBe(400)

    await app.inject({
      method: 'DELETE',
      url: `/api/v1/weight/photos/${id}`,
      headers: { authorization: `Bearer ${otherToken}` },
    })
    expect(await app.prisma.weightPhoto.count({ where: { id } })).toBe(1)
    await app.inject({
      method: 'DELETE',
      url: `/api/v1/weight/photos/${id}`,
      headers: { authorization: `Bearer ${token}` },
    })
    expect(await app.prisma.weightPhoto.count({ where: { id } })).toBe(0)
  })
})
