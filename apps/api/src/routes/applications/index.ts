import type { FastifyInstance } from 'fastify'
import { addInterviewSchema, saveApplicationSchema } from '../../schemas/memoire-schema.js'
import * as applicationService from '../../services/application-service.js'

// Epic 18 — /api/v1/applications
export default async function applicationRoutes(fastify: FastifyInstance): Promise<void> {
  const auth = { preHandler: [fastify.authenticate] }

  fastify.get('/', auth, async (req, reply) => {
    return reply.send({ data: await applicationService.list(fastify, req.user.sub), error: null })
  })

  fastify.get<{ Params: { id: string } }>('/:id', auth, async (req, reply) => {
    return reply.send({
      data: await applicationService.get(fastify, req.user.sub, req.params.id),
      error: null,
    })
  })

  fastify.post('/', auth, async (req, reply) => {
    const body = saveApplicationSchema.parse(req.body)
    return reply.send({
      data: await applicationService.create(fastify, req.user.sub, body),
      error: null,
    })
  })

  fastify.put<{ Params: { id: string } }>('/:id', auth, async (req, reply) => {
    const body = saveApplicationSchema.parse(req.body)
    return reply.send({
      data: await applicationService.update(fastify, req.user.sub, req.params.id, body),
      error: null,
    })
  })

  fastify.delete<{ Params: { id: string } }>('/:id', auth, async (req, reply) => {
    await applicationService.remove(fastify, req.user.sub, req.params.id)
    return reply.send({ data: { deleted: true }, error: null })
  })

  fastify.post<{ Params: { id: string } }>('/:id/interviews', auth, async (req, reply) => {
    const body = addInterviewSchema.parse(req.body)
    return reply.send({
      data: await applicationService.addInterview(fastify, req.user.sub, req.params.id, body),
      error: null,
    })
  })

  fastify.delete<{ Params: { id: string; interviewId: string } }>(
    '/:id/interviews/:interviewId',
    auth,
    async (req, reply) => {
      return reply.send({
        data: await applicationService.removeInterview(
          fastify,
          req.user.sub,
          req.params.id,
          req.params.interviewId,
        ),
        error: null,
      })
    },
  )
}
