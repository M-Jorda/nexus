import fp from 'fastify-plugin'
import { ZodError } from 'zod'
import { NexusError } from '../lib/nexus-error.js'

// `@fastify/error` (used by Fastify core and its official plugins, e.g.
// `@fastify/multipart`'s file-size-limit error) produces errors already
// carrying a real `code` and `statusCode` — without this branch, those fell
// through to a generic 500 `INTERNAL_ERROR` instead of e.g. the 413 they
// were actually constructed with.
interface FastifyStyleError {
  code: string
  statusCode: number
  message: string
}

function isFastifyStyleError(error: unknown): error is FastifyStyleError {
  return (
    typeof error === 'object' &&
    error !== null &&
    typeof (error as { code?: unknown }).code === 'string' &&
    typeof (error as { statusCode?: unknown }).statusCode === 'number'
  )
}

export default fp(async (fastify) => {
  fastify.setErrorHandler((error, req, reply) => {
    if (error instanceof NexusError) {
      reply.code(error.statusCode).send({
        data: null,
        error: { code: error.code, message: error.message, statusCode: error.statusCode },
      })
      return
    }

    if (error instanceof ZodError) {
      reply.code(400).send({
        data: null,
        error: { code: 'VALIDATION_ERROR', message: error.message, statusCode: 400 },
      })
      return
    }

    if (isFastifyStyleError(error)) {
      reply.code(error.statusCode).send({
        data: null,
        error: { code: error.code, message: error.message, statusCode: error.statusCode },
      })
      return
    }

    fastify.log.error(error)
    reply.code(500).send({
      data: null,
      error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred', statusCode: 500 },
    })
  })
})
