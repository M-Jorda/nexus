import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { generateJsonWithImage } from '../../services/ai/llm-chat-service.js'

// Mel, 2026-10-05 — the phone's AI relay with a photo (a dish to estimate):
// Claude reads it (Gemini standing in). The prompt lives on the phone, as for
// /ai/json; the photo is a few MB once encoded.
const PHOTO_BODY_LIMIT = 15 * 1024 * 1024
const CLAUDE_TIMEOUT_MS = 150_000

const bodySchema = z.object({
  // Mel, 2026-11-03: as /ai/json — the assistant sends its whole context with a file.
  prompt: z.string().min(1).max(60_000),
  system: z.string().min(1).max(4_000),
  schema: z.record(z.unknown()),
  model: z.enum(['opus', 'sonnet']).default('sonnet'),
  image: z.object({
    base64: z.string().min(1),
    // Mel, 2026-10-12: a document too (a contract, a ticket), read by the assistant.
    mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  }),
})

// ⚠️ AVANT LE LANCEMENT DE NEXUS ALPHA (Mel, 2026-11-04): Claude (Mel's
// subscription) is tried first for EVERY account here. Before a first
// invitation code is given, keep it for Mel's account only (the others straight
// to Gemini, then a local AI or their own key) — _bmad-output/planning-
// artifacts/alpha-launch-checklist.md.
export default async function aiVisionRoute(fastify: FastifyInstance): Promise<void> {
  fastify.post('/vision', { preHandler: [fastify.authenticate], bodyLimit: PHOTO_BODY_LIMIT }, async (req, reply) => {
    const body = bodySchema.parse(req.body)
    const { value, by } = await generateJsonWithImage(body.prompt, body.system, body.schema, body.image, {
      claude: body.model,
      claudeTimeoutMs: CLAUDE_TIMEOUT_MS,
      timeoutMs: 90_000,
    })
    return reply.send({ data: { value, by }, error: null })
  })
}
