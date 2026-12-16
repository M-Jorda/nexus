import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { readFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'
import { UPLOADS_DIR } from '../../../src/lib/audio-uploads.js'
import { transcriptionQueue } from '../../../src/workers/queue-registry.js'

loadRealEnv()

const TEST_EMAIL = `test-sync-${randomUUID()}@example.com`
const TEST_PASSWORD = 'correct-horse-battery-staple'

describe('sync routes (integration, real Postgres)', () => {
  let app: FastifyInstance
  let userId: string
  let accessToken: string
  let habitId: string
  const voiceNoteIds: string[] = []

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    const { hashPassword } = await import('../../../src/lib/password.js')

    app = buildApp()
    await app.ready()

    const passwordHash = await hashPassword(TEST_PASSWORD)
    const user = await app.prisma.user.create({ data: { email: TEST_EMAIL, passwordHash } })
    userId = user.id

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: TEST_EMAIL, password: TEST_PASSWORD },
    })
    accessToken = loginRes.json().data.accessToken

    const habit = await app.prisma.habit.create({
      data: { userId, name: 'Meditate', icon: '🧘', colour: '#4F7FFA', frequency: 'daily' },
    })
    habitId = habit.id
  })

  afterAll(async () => {
    for (const id of voiceNoteIds) {
      await unlink(join(UPLOADS_DIR, `${id}.m4a`)).catch(() => undefined)
      await unlink(join(UPLOADS_DIR, `${id}.wav`)).catch(() => undefined)
    }
    await app.prisma.syncOperation.deleteMany({ where: scopedTo(userId) })
    await app.prisma.note.deleteMany({ where: scopedTo(userId) })
    await app.prisma.habitLog.deleteMany({ where: scopedTo(userId) })
    await app.prisma.habit.deleteMany({ where: scopedTo(userId) })
    await app.redis.del(`refresh:${userId}`)
    await app.prisma.user.delete({ where: { id: userId } })
    await app.close()
  })

  function authHeaders(): { authorization: string } {
    return { authorization: `Bearer ${accessToken}` }
  }

  function op(overrides: Record<string, unknown>): Record<string, unknown> {
    return {
      idempotencyKey: randomUUID(),
      operationType: 'create',
      clientTimestamp: new Date().toISOString(),
      ...overrides,
    }
  }

  it('AC1: applies a batch of operations across entity types and returns per-operation results', async () => {
    const noteId = randomUUID()
    const eventId = randomUUID()

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sync',
      headers: authHeaders(),
      payload: {
        operations: [
          op({ entityType: 'note', entityId: noteId, payload: { content: 'Offline note' } }),
          op({
            entityType: 'event',
            entityId: eventId,
            payload: { title: 'Offline event', date: '2026-08-01' },
          }),
        ],
      },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json().data
    expect(body.results).toHaveLength(2)
    expect(body.results.every((r: { success: boolean }) => r.success)).toBe(true)
    expect(body.processedAt).toBeTruthy()

    const note = await app.prisma.note.findUnique({ where: { id: noteId } })
    expect(note?.content).toBe('Offline note')
    const event = await app.prisma.event.findUnique({ where: { id: eventId } })
    expect(event?.title).toBe('Offline event')
  })

  it("a dictation made away from the PC carries the phone's transcript as its content until Gemini's", async () => {
    const noteId = randomUUID()
    voiceNoteIds.push(noteId)
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sync',
      headers: authHeaders(),
      payload: {
        operations: [
          op({
            entityType: 'note',
            entityId: noteId,
            payload: {
              pendingTranscription: true,
              audioBase64: Buffer.from('fake wav bytes').toString('base64'),
              audioExtension: '.wav',
              content: '  Acheter du pain  ',
            },
          }),
        ],
      },
    })
    expect(res.json().data.results[0]).toMatchObject({ success: true })
    const note = await app.prisma.note.findUnique({ where: { id: noteId } })
    expect(note).toMatchObject({ content: 'Acheter du pain', pendingTranscription: true })
    const jobs = await transcriptionQueue.getJobs([
      'waiting',
      'delayed',
      'active',
      'completed',
      'failed',
    ])
    await jobs
      .find((j) => j.data.noteId === noteId)
      ?.remove()
      .catch(() => undefined)
  })

  it("Mel, 2026-10-12: a note sent the next morning keeps the phone's date (the sort reads « demain » from it)", async () => {
    const said = new Date(Date.now() - 10 * 3_600_000)
    const noteId = randomUUID()
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sync',
      headers: authHeaders(),
      payload: {
        operations: [
          op({
            entityType: 'note',
            entityId: noteId,
            payload: { content: 'Demain, finir le CPP', createdAt: said.toISOString() },
          }),
        ],
      },
    })
    expect(res.json().data.results[0]).toMatchObject({ success: true })
    const note = await app.prisma.note.findUnique({ where: { id: noteId } })
    expect(note?.createdAt.getTime()).toBe(said.getTime())
  })

  it('ignores a phone date in the future or too old (arrival time instead)', async () => {
    const future = randomUUID()
    const old = randomUUID()
    const before = Date.now()
    await app.inject({
      method: 'POST',
      url: '/api/v1/sync',
      headers: authHeaders(),
      payload: {
        operations: [
          op({
            entityType: 'note',
            entityId: future,
            payload: { content: 'Horloge en avance', createdAt: new Date(before + 86_400_000).toISOString() },
          }),
          op({
            entityType: 'note',
            entityId: old,
            payload: { content: 'Très vieille', createdAt: '2020-01-01T10:00:00.000Z' },
          }),
        ],
      },
    })
    for (const id of [future, old]) {
      const note = await app.prisma.note.findUnique({ where: { id } })
      expect(note?.createdAt.getTime()).toBeGreaterThanOrEqual(before - 1000)
      expect(note?.createdAt.getTime()).toBeLessThanOrEqual(Date.now())
    }
  })

  it('Mel, 2026-10-12: a dictation for the app (the Vent) arrives « Pour NEXUS », dated by the phone', async () => {
    const said = new Date(Date.now() - 3_600_000)
    const noteId = randomUUID()
    voiceNoteIds.push(noteId)
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sync',
      headers: authHeaders(),
      payload: {
        operations: [
          op({
            entityType: 'note',
            entityId: noteId,
            payload: {
              pendingTranscription: true,
              audioBase64: Buffer.from('fake wav bytes').toString('base64'),
              audioExtension: '.wav',
              createdAt: said.toISOString(),
              choice: { importance: 'app' },
            },
          }),
        ],
      },
    })
    expect(res.json().data.results[0]).toMatchObject({ success: true })
    const note = await app.prisma.note.findUnique({ where: { id: noteId } })
    expect(note).toMatchObject({ importance: 'app', importanceBy: 'mel', pendingTranscription: true })
    expect(note?.createdAt.getTime()).toBe(said.getTime())
    const jobs = await transcriptionQueue.getJobs(['waiting', 'delayed', 'active', 'completed', 'failed'])
    await jobs
      .find((j) => j.data.noteId === noteId)
      ?.remove()
      .catch(() => undefined)
  })

  it('Story 3.3 AC4: a queued voice note writes the audio to disk, creates a pendingTranscription placeholder, and enqueues transcribe-audio', async () => {
    const noteId = randomUUID()
    voiceNoteIds.push(noteId)
    const audioBase64 = Buffer.from('fake m4a bytes').toString('base64')

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sync',
      headers: authHeaders(),
      payload: {
        operations: [
          op({
            entityType: 'note',
            entityId: noteId,
            payload: { pendingTranscription: true, audioBase64, audioExtension: '.m4a' },
          }),
        ],
      },
    })

    expect(res.json().data.results[0]).toMatchObject({ success: true })

    const note = await app.prisma.note.findUnique({ where: { id: noteId } })
    expect(note).toMatchObject({ content: '', pendingTranscription: true })

    const written = await readFile(join(UPLOADS_DIR, `${noteId}.m4a`))
    expect(written.toString()).toBe('fake m4a bytes')

    // Any state, not just waiting/delayed — the real transcription-worker.ts
    // (running continuously in this dev stack) can pick the job up and move
    // it to active/completed before this assertion runs; that's a sign the
    // job was enqueued correctly, not a reason to fail the test.
    const jobs = await transcriptionQueue.getJobs([
      'waiting',
      'delayed',
      'active',
      'completed',
      'failed',
    ])
    const job = jobs.find((j) => j.data.noteId === noteId)
    expect(job).toBeDefined()
    expect(job?.data.audioPath).toBe(join(UPLOADS_DIR, `${noteId}.m4a`))
    await job?.remove().catch(() => undefined)
  })

  it('CaptureSheet dedup fix: a voice-note sync op reusing an id that already has a real note (the online /ai/transcribe attempt actually succeeded server-side before the client fell back offline) upserts onto that same note instead of creating a duplicate', async () => {
    const noteId = randomUUID()
    voiceNoteIds.push(noteId)
    await app.prisma.note.create({
      data: {
        id: noteId,
        userId,
        content: 'Already transcribed for real',
        tags: ['test'],
        language: 'fr',
      },
    })

    const audioBase64 = Buffer.from('late-arriving offline fallback bytes').toString('base64')
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sync',
      headers: authHeaders(),
      payload: {
        operations: [
          op({
            entityType: 'note',
            entityId: noteId,
            payload: { pendingTranscription: true, audioBase64, audioExtension: '.m4a' },
          }),
        ],
      },
    })

    expect(res.json().data.results[0]).toMatchObject({ success: true })

    // applyVoiceNote's upsert is a no-op `update: {}` whenever the note
    // already existed — the real content must survive untouched, and there
    // must still be exactly one row for this id (no duplicate note).
    const note = await app.prisma.note.findUnique({ where: { id: noteId } })
    expect(note?.content).toBe('Already transcribed for real')
    expect(note?.pendingTranscription).toBe(false)
    const countForId = await app.prisma.note.count({ where: { id: noteId } })
    expect(countForId).toBe(1)

    const job = (
      await transcriptionQueue.getJobs(['waiting', 'delayed', 'active', 'completed', 'failed'])
    ).find((j) => j.data.noteId === noteId)
    await job?.remove().catch(() => undefined)
  })

  it('rejects a voice-note sync operation with a non-allowlisted audioExtension (path traversal guard)', async () => {
    const noteId = randomUUID()
    const audioBase64 = Buffer.from('irrelevant').toString('base64')

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sync',
      headers: authHeaders(),
      payload: {
        operations: [
          op({
            entityType: 'note',
            entityId: noteId,
            payload: { pendingTranscription: true, audioBase64, audioExtension: '/../../evil.js' },
          }),
        ],
      },
    })

    expect(res.json().data.results[0]).toMatchObject({ success: false, error: 'VALIDATION_ERROR' })
    const note = await app.prisma.note.findUnique({ where: { id: noteId } })
    expect(note).toBeNull()
  })

  it('AC2: replaying the same idempotencyKey does not reprocess the operation', async () => {
    const noteId = randomUUID()
    const operation = op({
      entityType: 'note',
      entityId: noteId,
      payload: { content: 'First version' },
    })

    const first = await app.inject({
      method: 'POST',
      url: '/api/v1/sync',
      headers: authHeaders(),
      payload: { operations: [operation] },
    })
    expect(first.json().data.results[0]).toMatchObject({
      idempotencyKey: operation.idempotencyKey,
      success: true,
    })

    // Same idempotencyKey, different payload — must NOT overwrite the note.
    const replay = await app.inject({
      method: 'POST',
      url: '/api/v1/sync',
      headers: authHeaders(),
      payload: { operations: [{ ...operation, payload: { content: 'Should be ignored' } }] },
    })
    expect(replay.json().data.results[0]).toMatchObject({
      idempotencyKey: operation.idempotencyKey,
      success: true,
    })

    const note = await app.prisma.note.findUnique({ where: { id: noteId } })
    expect(note?.content).toBe('First version')
  })

  it('AC3: an operation with an older clientTimestamp than one already applied is superseded (last-write-wins)', async () => {
    const eventId = randomUUID()
    const early = new Date('2026-01-01T00:00:00.000Z')
    const late = new Date('2026-01-02T00:00:00.000Z')

    const laterOp = op({
      entityType: 'event',
      entityId: eventId,
      clientTimestamp: late.toISOString(),
      payload: { title: 'Later title', date: '2026-08-02' },
    })
    const earlierOp = op({
      entityType: 'event',
      entityId: eventId,
      clientTimestamp: early.toISOString(),
      payload: { title: 'Earlier title (stale)', date: '2026-08-02' },
    })

    await app.inject({
      method: 'POST',
      url: '/api/v1/sync',
      headers: authHeaders(),
      payload: { operations: [laterOp] },
    })
    const staleRes = await app.inject({
      method: 'POST',
      url: '/api/v1/sync',
      headers: authHeaders(),
      payload: { operations: [earlierOp] },
    })

    // The stale write is still acknowledged...
    expect(staleRes.json().data.results[0]).toMatchObject({ success: true })
    // ...but must not have overwritten the later value.
    const event = await app.prisma.event.findUnique({ where: { id: eventId } })
    expect(event?.title).toBe('Later title')
  })

  it('AC4: one invalid operation in a batch fails alone; the rest of the batch still succeeds', async () => {
    const validNoteId = randomUUID()
    const invalidNoteId = randomUUID()

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sync',
      headers: authHeaders(),
      payload: {
        operations: [
          op({ entityType: 'note', entityId: validNoteId, payload: { content: 'Valid note' } }),
          // Empty content fails createNoteSchema's min(1).
          op({ entityType: 'note', entityId: invalidNoteId, payload: { content: '' } }),
        ],
      },
    })

    expect(res.statusCode).toBe(200)
    const results = res.json().data.results as Array<{ success: boolean; error?: string }>
    expect(results[0]).toMatchObject({ success: true })
    expect(results[1]).toMatchObject({ success: false, error: 'VALIDATION_ERROR' })

    const validNote = await app.prisma.note.findUnique({ where: { id: validNoteId } })
    expect(validNote).not.toBeNull()
  })

  it('applies a habit_log operation keyed by (habitId, date), not the client id', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sync',
      headers: authHeaders(),
      payload: {
        operations: [
          op({
            entityType: 'habit_log',
            entityId: randomUUID(),
            payload: { habitId, date: '2026-07-15', completed: true },
          }),
        ],
      },
    })

    expect(res.json().data.results[0]).toMatchObject({ success: true })
    const log = await app.prisma.habitLog.findUnique({
      where: { habitId_date: { habitId, date: new Date('2026-07-15T00:00:00.000Z') } },
    })
    expect(log?.completed).toBe(true)
  })

  it('rejects a habit_log operation for a habit owned by another user', async () => {
    const otherUser = await app.prisma.user.create({
      data: { email: `test-sync-other-${randomUUID()}@example.com`, passwordHash: 'x' },
    })
    const otherHabit = await app.prisma.habit.create({
      data: {
        userId: otherUser.id,
        name: 'Not yours',
        icon: '🚫',
        colour: '#000000',
        frequency: 'daily',
      },
    })

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sync',
      headers: authHeaders(),
      payload: {
        operations: [
          op({
            entityType: 'habit_log',
            entityId: randomUUID(),
            payload: { habitId: otherHabit.id, date: '2026-07-16', completed: true },
          }),
        ],
      },
    })

    expect(res.json().data.results[0]).toMatchObject({ success: false, error: 'FORBIDDEN' })

    await app.prisma.habit.delete({ where: { id: otherHabit.id } })
    await app.prisma.user.delete({ where: { id: otherUser.id } })
  })

  it('rejects GET-less unauthenticated sync requests', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sync',
      payload: { operations: [] },
    })
    expect(res.statusCode).toBe(401)
  })

  // Deferred-work.md, Epic 10 review: "TOCTOU théorique sur isStale() et
  // assertNotOwnedByAnotherUser()" — two genuinely concurrent sync requests
  // for the *same* entity (two devices syncing at once) could both read
  // "not stale" before either had written, letting an older clientTimestamp
  // win over a newer one depending on which request's write happened to
  // commit last. Fixed by wrapping isStale()+applyOperation() in one
  // transaction guarded by a per-entity Postgres advisory lock
  // (withEntityLock in sync-service.ts).
  //
  // Two separate requests (not two operations in one batch — the batch loop
  // is already sequential) are fired via Promise.all so both HTTP requests,
  // and the Prisma queries they issue, are genuinely in flight at once
  // against the real connection pool. Whichever physically commits its
  // write first, the *other* transaction must block on the advisory lock and
  // then correctly re-read that write — so the final state always reflects
  // the later clientTimestamp, never a race-dependent coin flip. Without the
  // fix this assertion is flaky (fails only on some interleavings); with it,
  // it is deterministic.
  it('AC3 concurrency: two genuinely concurrent syncs of the same entity still resolve to the later clientTimestamp', async () => {
    const eventId = randomUUID()
    const early = new Date('2026-02-01T00:00:00.000Z')
    const late = new Date('2026-02-02T00:00:00.000Z')

    const earlierOp = op({
      entityType: 'event',
      entityId: eventId,
      clientTimestamp: early.toISOString(),
      payload: { title: 'Concurrent — earlier', date: '2026-08-03' },
    })
    const laterOp = op({
      entityType: 'event',
      entityId: eventId,
      clientTimestamp: late.toISOString(),
      payload: { title: 'Concurrent — later', date: '2026-08-03' },
    })

    const [earlierRes, laterRes] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/api/v1/sync',
        headers: authHeaders(),
        payload: { operations: [earlierOp] },
      }),
      app.inject({
        method: 'POST',
        url: '/api/v1/sync',
        headers: authHeaders(),
        payload: { operations: [laterOp] },
      }),
    ])

    // Both requests are acknowledged as applied — a stale write is a
    // silent no-op superseded by a newer one, never a client-visible error.
    expect(earlierRes.json().data.results[0]).toMatchObject({ success: true })
    expect(laterRes.json().data.results[0]).toMatchObject({ success: true })

    const event = await app.prisma.event.findUnique({ where: { id: eventId } })
    expect(event?.title).toBe('Concurrent — later')
  })
})
