import type { FastifyInstance } from 'fastify'
import { syncRequestSchema, syncSnapshotQuerySchema } from '../../schemas/sync-schema.js'
import { processSyncBatch } from '../../services/sync-service.js'
import { buildSnapshot } from '../../services/generic-sync.js'

// Default bodyLimit is 1 MiB — Story 3.3 AC4 carries base64-encoded voice-note
// audio in this route's JSON payload for offline-queued recordings, which
// can exceed that easily. Scoped to this route only (not the whole Fastify
// instance) — matches @fastify/multipart's 25MB limit for the online upload
// path (routes/ai/transcribe.ts) without widening every other route's
// acceptable body size.
const SYNC_BODY_LIMIT = 25 * 1024 * 1024

export default async function syncRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.post('/', { preHandler: [fastify.authenticate], bodyLimit: SYNC_BODY_LIMIT }, async (req, reply) => {
    const { operations } = syncRequestSchema.parse(req.body)
    const results = await processSyncBatch(fastify, req.user.sub, operations)
    return reply.send({ data: { results, processedAt: new Date().toISOString() }, error: null })
  })

  // Epic 26: the phone's local-first tables, read back after each push.
  fastify.get('/snapshot', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const { tables } = syncSnapshotQuerySchema.parse(req.query)
    return reply.send({ data: await buildSnapshot(fastify, req.user.sub, tables), error: null })
  })
}
