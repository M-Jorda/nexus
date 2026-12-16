import type { FastifyInstance } from 'fastify'
import { listTasksQuerySchema, saveTaskSchema } from '../../schemas/memoire-schema.js'
import * as taskService from '../../services/task-service.js'

// Epic 17 — /api/v1/tasks
export default async function taskRoutes(fastify: FastifyInstance): Promise<void> {
  const auth = { preHandler: [fastify.authenticate] }

  fastify.get('/', auth, async (req, reply) => {
    const { status } = listTasksQuerySchema.parse(req.query)
    return reply.send({ data: await taskService.list(fastify, req.user.sub, status), error: null })
  })

  fastify.post('/', auth, async (req, reply) => {
    const body = saveTaskSchema.parse(req.body)
    return reply.send({ data: await taskService.create(fastify, req.user.sub, body), error: null })
  })

  fastify.put<{ Params: { id: string } }>('/:id', auth, async (req, reply) => {
    const body = saveTaskSchema.parse(req.body)
    return reply.send({
      data: await taskService.update(fastify, req.user.sub, req.params.id, body),
      error: null,
    })
  })

  fastify.delete<{ Params: { id: string } }>('/:id', auth, async (req, reply) => {
    await taskService.remove(fastify, req.user.sub, req.params.id)
    return reply.send({ data: { deleted: true }, error: null })
  })
}
