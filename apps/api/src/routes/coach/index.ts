import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { PHONE_TREND_KINDS } from '@nexus/types'
import * as coachService from '../../services/coach-service.js'
import { calendarDateSchema } from '../../lib/date-schema.js'

const phoneAlertsSchema = z.object({
  alerts: z
    .array(
      z.object({
        id: z.string().uuid(),
        kind: z.enum(PHONE_TREND_KINDS),
        day: calendarDateSchema,
        title: z.string().trim().min(1).max(120),
        body: z.string().trim().min(1).max(600),
        dismissed: z.boolean().default(false),
      }),
    )
    .max(50),
})

// Epic 20 — /api/v1/coach
export default async function coachRoutes(fastify: FastifyInstance): Promise<void> {
  const auth = { preHandler: [fastify.authenticate] }

  fastify.get('/', auth, async (req, reply) => {
    return reply.send({ data: await coachService.getCoach(fastify, req.user.sub), error: null })
  })

  fastify.get<{ Params: { id: string } }>('/reviews/:id', auth, async (req, reply) => {
    return reply.send({
      data: await coachService.getReview(fastify, req.user.sub, req.params.id),
      error: null,
    })
  })

  // Mel, 2026-10-12 — the alerts the phone raised away from the PC.
  fastify.post('/alerts/phone', auth, async (req, reply) => {
    const { alerts } = phoneAlertsSchema.parse(req.body)
    const kept = await coachService.recordPhoneAlerts(fastify, req.user.sub, alerts)
    return reply.send({ data: { kept }, error: null })
  })

  fastify.post<{ Params: { id: string } }>('/alerts/:id/dismiss', auth, async (req, reply) => {
    await coachService.dismissAlert(fastify, req.user.sub, req.params.id)
    return reply.send({ data: { dismissed: true }, error: null })
  })
}
