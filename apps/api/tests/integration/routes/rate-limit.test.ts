import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { loadRealEnv } from '../../load-real-env.js'

loadRealEnv()

// Own dedicated app instance (not shared with any other test file) so this
// file's request bursts can't push another suite's counters over its
// threshold, and so another suite's traffic can't make this one flaky —
// @fastify/rate-limit's default store is in-memory per Fastify instance
// (see plugins/rate-limit.ts for why Redis was deliberately not used here).
describe('rate limiting (integration)', () => {
  let app: FastifyInstance

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    app = buildApp()
    await app.ready()
  })

  afterAll(async () => {
    await app.close()
  })

  it('POST /auth/login enforces its stricter 10 req/min bucket', async () => {
    const statusCodes: number[] = []
    for (let i = 0; i < 11; i += 1) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'nobody@example.com', password: 'wrong-password' },
      })
      statusCodes.push(res.statusCode)
    }

    // First 10 requests reach the real auth logic (401 — unknown user, not
    // throttled); the 11th is rejected by the limiter before that.
    expect(statusCodes.slice(0, 10).every((code) => code === 401)).toBe(true)
    expect(statusCodes[10]).toBe(429)

    const throttled = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'nobody@example.com', password: 'wrong-password' },
    })
    const body = throttled.json()
    expect(body.data).toBeNull()
    expect(body.error.statusCode).toBe(429)
  })

  it('a route with no stricter override (GET /health) tolerates well over 10 req/min, governed only by the global 100 req/min bucket', async () => {
    const statusCodes: number[] = []
    for (let i = 0; i < 15; i += 1) {
      const res = await app.inject({ method: 'GET', url: '/health' })
      statusCodes.push(res.statusCode)
    }
    expect(statusCodes.every((code) => code === 200)).toBe(true)
  })
})
