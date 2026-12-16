import { z } from 'zod'

export const createMentionSchema = z.object({
  personId: z.string().uuid(),
  entryType: z.enum(['note', 'dream', 'event']),
  entryId: z.string().uuid(),
  idempotencyKey: z.string().uuid().optional(),
})
export type CreateMentionInput = z.infer<typeof createMentionSchema>
