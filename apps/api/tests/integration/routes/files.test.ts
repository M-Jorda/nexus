import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'

loadRealEnv()
// Never Mel's real fichiers/ folder.
const dir = await mkdtemp(join(tmpdir(), 'nexus-files-'))
process.env.NEXUS_FILES_DIR = dir

const generateJsonWithImage = vi.fn(async () => ({
  value: { summary: 'Billet de train Paris → Madrid le jeudi 12 novembre 2026, départ 8 h 15.' },
  by: 'claude' as const,
}))
vi.mock('../../../src/services/ai/llm-chat-service.js', async (original) => ({
  ...(await original<typeof import('../../../src/services/ai/llm-chat-service.js')>()),
  generateJsonWithImage,
}))

// Mel, 2026-10-12 — « tous les fichiers passés seront lus et alimenteront
// l'app, mais je veux garder une copie sur le PC, toujours ».
describe('files kept on the PC (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let headers: Record<string, string>
  const queued: Array<{ name: string; data: unknown }> = []

  beforeAll(async () => {
    const queues = await import('../../../src/workers/queue-registry.js')
    // The queues are shared with the live stack: nothing reaches its workers.
    for (const queue of [queues.maintenanceQueue, queues.sortQueue, queues.embeddingQueue, queues.graphQueue]) {
      vi.spyOn(queue, 'add').mockImplementation((async (name: string, data: unknown) => {
        queued.push({ name, data })
        return {} as never
      }) as never)
    }
    const { buildApp } = await import('../../../src/app.js')
    app = buildApp()
    await app.ready()
    userId = (await app.prisma.user.create({ data: { email: `test-files-${randomUUID()}@example.com`, passwordHash: 'x' } }))
      .id
    headers = { authorization: `Bearer ${app.jwt.sign({ sub: userId, type: 'access' })}` }
  })

  afterAll(async () => {
    await app.prisma.storedFile.deleteMany({ where: scopedTo(userId) })
    await app.prisma.note.deleteMany({ where: scopedTo(userId) })
    await app.prisma.user.delete({ where: { id: userId } })
    await app.close()
    await rm(dir, { recursive: true, force: true })
  })

  function multipart(fields: Record<string, string>, file: { name: string; type: string; bytes: Buffer }) {
    const boundary = `----nexus${randomUUID()}`
    const parts: Buffer[] = []
    for (const [name, value] of Object.entries(fields)) {
      parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`))
    }
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`,
      ),
      file.bytes,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    )
    return { payload: Buffer.concat(parts), headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` } }
  }

  it('keeps a file from the web page on the PC, lists it, gives it back, and has it read', async () => {
    const bytes = Buffer.from('%PDF-1.4 billet')
    const body = multipart({ source: 'web' }, { name: 'billet madrid.pdf', type: 'application/pdf', bytes })
    const res = await app.inject({ method: 'POST', url: '/api/v1/files', ...body })
    expect(res.statusCode).toBe(200)
    const saved = res.json().data
    expect(saved).toMatchObject({ name: 'billet madrid.pdf', mimeType: 'application/pdf', source: 'web', readAt: null })
    // On the PC's disk, named by its id (never by the name sent).
    expect(await readFile(join(dir, `${saved.id}.pdf`))).toEqual(bytes)
    expect(queued).toContainEqual({ name: 'read-file', data: { fileId: saved.id } })

    const list = await app.inject({ method: 'GET', url: '/api/v1/files', headers })
    expect(list.json().data.map((file: { id: string }) => file.id)).toContain(saved.id)
    const download = await app.inject({ method: 'GET', url: `/api/v1/files/${saved.id}/download`, headers })
    expect(download.statusCode).toBe(200)
    expect(download.rawPayload).toEqual(bytes)

    // The job: Claude reads it, its note goes to the sort.
    const { readStoredFile } = await import('../../../src/services/file-service.js')
    expect(await readStoredFile(app.prisma as never, saved.id)).toBe('read')
    const file = await app.prisma.storedFile.findUniqueOrThrow({ where: { id: saved.id } })
    expect(file.readAt).not.toBeNull()
    const note = await app.prisma.note.findUniqueOrThrow({ where: { id: file.noteId! } })
    expect(note.content).toContain('📎 billet madrid.pdf')
    expect(note.content).toContain('Paris → Madrid')
    // Mel, 2026-10-21: filed by the AI like any note (« Mes papiers », an
    // event ahead…), not « Pour NEXUS » by Mel's hand.
    expect(note).toMatchObject({ importance: null, importanceBy: null })
    expect(queued).toContainEqual({ name: 'sort-note', data: { noteId: note.id } })
    expect(await readStoredFile(app.prisma as never, saved.id)).toBe('already')
  })

  it('a file read on the phone already is kept with its note, not read again; a retry keeps one copy', async () => {
    const note = await app.prisma.note.create({ data: { userId, content: '📎 contrat.pdf\nBail', tags: [] } })
    const id = randomUUID()
    const send = () =>
      app.inject({
        method: 'POST',
        url: '/api/v1/files',
        ...multipart(
          { id, noteId: note.id, source: 'phone' },
          { name: 'contrat.pdf', type: 'application/pdf', bytes: Buffer.from('%PDF contrat') },
        ),
      })
    const before = queued.length
    expect((await send()).json().data).toMatchObject({ id, noteId: note.id, source: 'phone' })
    expect((await send()).statusCode).toBe(200)
    expect(await app.prisma.storedFile.count({ where: { id } })).toBe(1)
    expect((await app.prisma.storedFile.findUniqueOrThrow({ where: { id } })).readAt).not.toBeNull()
    expect(queued.slice(before).some((job) => job.name === 'read-file')).toBe(false)
  })

  it('a phone file whose note has not arrived yet waits (409), never read twice', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/files',
      ...multipart(
        { id: randomUUID(), noteId: randomUUID(), source: 'phone' },
        { name: 'x.pdf', type: 'application/pdf', bytes: Buffer.from('%PDF') },
      ),
    })
    expect(res.statusCode).toBe(409)
    expect(res.json().error.code).toBe('NOTE_NOT_YET')
  })

  it("never gives a file to someone else, and needs a session", async () => {
    const other = app.jwt.sign({ sub: randomUUID(), type: 'access' })
    const [file] = await app.prisma.storedFile.findMany({ where: { userId }, take: 1 })
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/files/${file!.id}/download`,
      headers: { authorization: `Bearer ${other}` },
    })
    expect(res.statusCode).toBe(404)
    expect((await app.inject({ method: 'GET', url: '/api/v1/files' })).statusCode).toBe(401)
  })

  it('serves the web page', async () => {
    const res = await app.inject({ method: 'GET', url: '/web' })
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toContain('text/html')
    expect(res.body).toContain('NEXUS · Fichiers')
  })
})
