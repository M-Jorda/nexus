import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { setTestEnv } from '../tests/test-env.js'

setTestEnv()

describe('buildApp', () => {
  let app: FastifyInstance

  beforeAll(async () => {
    const { buildApp } = await import('./app.js')
    app = buildApp()
    await app.ready()
  })

  afterAll(async () => {
    await app.close()
  })

  it('responds to GET /health without authentication', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ status: 'ok' })
  })

  it('decorates config, prisma, redis, and authenticate on the instance', () => {
    expect(app.config).toBeDefined()
    expect(app.prisma).toBeDefined()
    expect(app.redis).toBeDefined()
    expect(typeof app.authenticate).toBe('function')
  })
})
