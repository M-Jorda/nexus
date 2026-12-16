import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import * as practiceService from '../../services/practice-service.js'
import * as ventService from '../../services/vent-service.js'

const setupSchema = z
  .object({
    socles: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(100),
            icon: z.string().trim().min(1).max(10),
            autoRule: z.enum(['steps', 'workout']).nullable().default(null),
            minimal: z.string().trim().min(1).max(200).nullable().optional(),
          })
          .strict(),
      )
      .min(1)
      .max(10),
  })
  .strict()
const socleName = z.string().trim().min(1).max(100)
const addSocleSchema = z.object({ name: socleName, required: z.boolean() }).strict()
const updateSocleSchema = z
  .object({ name: socleName.optional(), required: z.boolean().optional() })
  .strict()
  .refine((input) => input.name !== undefined || input.required !== undefined, 'Nothing to update')
const socleParams = z.object({ habitId: z.string().uuid() })
const examenSchema = z.object({ noteId: z.string().uuid() }).strict()
const learningSchema = z.object({ habitId: z.string().uuid(), noteId: z.string().uuid() }).strict()

// Epic 21 — /api/v1/practice (La Voie, la Terre)
export default async function practiceRoutes(fastify: FastifyInstance): Promise<void> {
  const auth = { preHandler: [fastify.authenticate] }

  fastify.get('/today', auth, async (req, reply) => {
    return reply.send({ data: await practiceService.today(fastify, req.user.sub), error: null })
  })

  // Epic 24 (Vent): what Mel learnt from other schools.
  fastify.get('/vent', auth, async (req, reply) => {
    return reply.send({ data: await ventService.getVent(fastify, req.user.sub), error: null })
  })

  fastify.post('/setup', auth, async (req, reply) => {
    const { socles } = setupSchema.parse(req.body)
    return reply.send({
      data: { created: await practiceService.setup(fastify, req.user.sub, socles) },
      error: null,
    })
  })

  // Mel, 2026-09-27: required and secondary socles, managed from the app.
  fastify.post('/socles', auth, async (req, reply) => {
    const input = addSocleSchema.parse(req.body)
    return reply.send({ data: await practiceService.addSocle(fastify, req.user.sub, input), error: null })
  })

  fastify.patch('/socles/:habitId', auth, async (req, reply) => {
    const { habitId } = socleParams.parse(req.params)
    await practiceService.updateSocle(fastify, req.user.sub, habitId, updateSocleSchema.parse(req.body))
    return reply.send({ data: { updated: true }, error: null })
  })

  fastify.delete('/socles/:habitId', auth, async (req, reply) => {
    const { habitId } = socleParams.parse(req.params)
    await practiceService.removeSocle(fastify, req.user.sub, habitId)
    return reply.send({ data: { removed: true }, error: null })
  })

  // Epic 22 (Eau): a learning dictated from a socle.
  fastify.post('/learning', auth, async (req, reply) => {
    const { habitId, noteId } = learningSchema.parse(req.body)
    return reply.send({
      data: await practiceService.recordLearning(fastify, req.user.sub, habitId, noteId),
      error: null,
    })
  })

  fastify.post('/examen', auth, async (req, reply) => {
    const { noteId } = examenSchema.parse(req.body)
    await practiceService.recordExamen(fastify, req.user.sub, noteId)
    return reply.send({ data: { recorded: true }, error: null })
  })
}
