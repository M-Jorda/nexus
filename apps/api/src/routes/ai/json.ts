import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { generateJsonWithSource } from '../../services/ai/llm-chat-service.js'

// Mel, 2026-10-05 — the phone's AI relay: its prompts (the lesson test,
// apps/mobile/src/learning/lesson-test.ts) answered by Claude through the
// subscription, Gemini standing in. The same prompts go straight to Gemini
// from the phone when the PC is off, so they live in one place: the phone.
const bodySchema = z.object({
  prompt: z.string().min(1).max(60_000),
  system: z.string().min(1).max(4_000),
  schema: z.record(z.unknown()),
  model: z.enum(['opus', 'sonnet']).default('sonnet'),
})

const CLAUDE_TIMEOUT_MS = 120_000

// ⚠️ AVANT LE LANCEMENT DE NEXUS ALPHA (Mel, 2026-11-04): Claude (Mel's
// subscription) is tried first for EVERY account here. Before a first
// invitation code is given, keep it for Mel's account only (the others straight
// to Gemini, then a local AI or their own key) — _bmad-output/planning-
// artifacts/alpha-launch-checklist.md.
export default async function aiJsonRoute(fastify: FastifyInstance): Promise<void> {
  fastify.post('/json', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const body = bodySchema.parse(req.body)
    const { value, by } = await generateJsonWithSource(body.prompt, body.system, body.schema, {
      claude: body.model,
      claudeTimeoutMs: CLAUDE_TIMEOUT_MS,
      temperature: 0.4,
    })
    return reply.send({ data: { value, by }, error: null })
  })
}
