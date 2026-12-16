import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { energyEstimateQuerySchema } from '../../schemas/activity-schema.js'
import * as energyService from '../../services/energy-service.js'
import * as weightReviewService from '../../services/weight-review-service.js'

const reviewRequestSchema = z.object({ today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })
const decisionSchema = z.object({ decision: z.enum(['applied', 'dismissed']) })

export default async function energyRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get('/estimate', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const query = energyEstimateQuerySchema.parse(req.query)
    const estimate = await energyService.estimate(fastify, req.user.sub, query)
    return reply.send({ data: estimate, error: null })
  })

  // Mel, 2026-10-04 — the Sunday review: made once per week (the phone's
  // own date says which week), then returned as kept.
  fastify.post('/weight-review', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const { today } = reviewRequestSchema.parse(req.body)
    const review = await weightReviewService.runReview(fastify, req.user.sub, today)
    return reply.send({ data: review, error: null })
  })

  fastify.get('/weight-review', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const reviews = await weightReviewService.listReviews(fastify, req.user.sub)
    return reply.send({ data: reviews, error: null })
  })

  fastify.post<{ Params: { id: string } }>(
    '/weight-review/:id/decision',
    { preHandler: [fastify.authenticate] },
    async (req, reply) => {
      const { decision } = decisionSchema.parse(req.body)
      const review = await weightReviewService.decide(
        fastify,
        req.user.sub,
        req.params.id,
        decision,
      )
      return reply.send({ data: review, error: null })
    },
  )
}
