import type { FastifyInstance } from 'fastify'
import { WEB_PAGE } from './page.js'

// Mel, 2026-10-12 — the web page (files between the PC and the phone), on
// the API's own origin: http://localhost:3001/web from the PC.
export default async function webRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get('/', async (_req, reply) =>
    reply
      .header('content-type', 'text/html; charset=utf-8')
      .header('cache-control', 'no-store')
      .header('x-frame-options', 'DENY')
      .send(WEB_PAGE),
  )
}
