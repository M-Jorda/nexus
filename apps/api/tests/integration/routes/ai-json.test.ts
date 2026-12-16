import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'

loadRealEnv()

// Mel, 2026-10-05 — the phone's AI relay: Claude (or Gemini standing in)
// answers the phone's own prompts; the AI itself stands in here.
const generateJsonWithSource = vi.fn(async () => ({ value: { verdict: 'right' }, by: 'claude' as const }))
const generateJsonWithImage = vi.fn(async () => ({ value: { reply: 'Billet lu' }, by: 'claude' as const }))
vi.mock('../../../src/services/ai/llm-chat-service.js', async (original) => ({
  ...(await original<typeof import('../../../src/services/ai/llm-chat-service.js')>()),
  generateJsonWithSource,
  generateJsonWithImage,
}))

describe('POST /ai/json (integration)', () => {
  let app: FastifyInstance
  let token: string

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    app = buildApp()
    await app.ready()
    token = app.jwt.sign({ sub: randomUUID(), type: 'access' })
  })

  afterAll(async () => {
    await app.close()
  })

  const post = (payload: unknown, auth = true) =>
    app.inject({
      method: 'POST',
      url: '/api/v1/ai/json',
      headers: auth ? { authorization: `Bearer ${token}` } : {},
      payload: payload as object,
    })

  it('answers the phone with the value and who gave it, Claude asked with the model sent', async () => {
    const res = await post({ prompt: 'Grade this.', system: 'You grade.', schema: { type: 'OBJECT' }, model: 'opus' })
    expect(res.statusCode).toBe(200)
    expect(res.json().data).toEqual({ value: { verdict: 'right' }, by: 'claude' })
    expect(generateJsonWithSource).toHaveBeenCalledWith(
      'Grade this.',
      'You grade.',
      { type: 'OBJECT' },
      expect.objectContaining({ claude: 'opus' }),
    )
  })

  it('refuses without a session or with a malformed request', async () => {
    expect((await post({ prompt: 'x', system: 'y', schema: {} }, false)).statusCode).toBe(401)
    expect((await post({ prompt: '', system: 'y', schema: {} })).statusCode).toBe(400)
    expect((await post({ prompt: 'x', system: 'y', schema: {}, model: 'fable' })).statusCode).toBe(400)
  })

  // Mel, 2026-10-12 — the assistant reads a joined document (a ticket, a contract).
  it('/ai/vision takes a PDF as well as a photo, and nothing else', async () => {
    const vision = (mimeType: string) =>
      app.inject({
        method: 'POST',
        url: '/api/v1/ai/vision',
        headers: { authorization: `Bearer ${token}` },
        payload: { prompt: 'Lis.', system: 'Tu lis.', schema: { type: 'OBJECT' }, image: { base64: 'JVBERi0=', mimeType } },
      })
    const res = await vision('application/pdf')
    expect(res.statusCode).toBe(200)
    expect(res.json().data).toEqual({ value: { reply: 'Billet lu' }, by: 'claude' })
    expect(generateJsonWithImage).toHaveBeenCalledWith(
      'Lis.',
      'Tu lis.',
      { type: 'OBJECT' },
      { base64: 'JVBERi0=', mimeType: 'application/pdf' },
      expect.objectContaining({ claude: 'sonnet' }),
    )
    expect((await vision('application/zip')).statusCode).toBe(400)
  })

  // Mel, 2026-11-03 — a shared file sends the assistant's whole context: past
  // 20 000 characters the PC refused it (400) and Gemini answered alone.
  it('/ai/vision takes a prompt as long as /ai/json does', async () => {
    const vision = (prompt: string) =>
      app.inject({
        method: 'POST',
        url: '/api/v1/ai/vision',
        headers: { authorization: `Bearer ${token}` },
        payload: { prompt, system: 'Tu lis.', schema: { type: 'OBJECT' }, image: { base64: 'iVBORw==', mimeType: 'image/png' } },
      })
    expect((await vision('x'.repeat(25_000))).statusCode).toBe(200)
    expect((await vision('x'.repeat(60_001))).statusCode).toBe(400)
  })
})
