import { z } from 'zod'

const MAX_QUESTION_LENGTH = 500

export const createChatQuerySchema = z.object({
  question: z.string().trim().min(1).max(MAX_QUESTION_LENGTH),
})
export type CreateChatQueryInput = z.infer<typeof createChatQuerySchema>

// architecture.md: "Workers must validate job data against these types
// before processing." Field shape mirrors packages/types/src/jobs.ts's
// `ChatQueryJob`.
export const chatQueryJobSchema = z.object({
  chatQueryId: z.string().uuid(),
  userId: z.string().uuid(),
  question: z.string().trim().min(1),
})
