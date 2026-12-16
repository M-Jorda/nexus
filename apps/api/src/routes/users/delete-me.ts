import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { deleteAccount } from '../../services/account-service.js'

const bodySchema = z.object({ password: z.string().min(1).max(200) })

// Mel, 2026-11-04 — « Supprimer mon compte » (RGPD): services/account-service.ts.
export default async function deleteMeRoute(fastify: FastifyInstance): Promise<void> {
  fastify.delete(
    '/me',
    {
      preHandler: [fastify.authenticate],
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      const { password } = bodySchema.parse(req.body)
      await deleteAccount(fastify, req.user.sub, password)
      return reply.send({ data: { deleted: true }, error: null })
    },
  )
}
