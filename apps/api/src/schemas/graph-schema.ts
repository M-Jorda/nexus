import { z } from 'zod'

// Validates BullMQ job payloads before a worker acts on them —
// architecture.md: "Workers must validate job data against these types
// before processing." Field shapes mirror packages/types/src/jobs.ts.
export const generateEmbeddingsJobSchema = z.object({
  entityType: z.enum(['note', 'dream']),
  entityId: z.string().uuid(),
})

export const syncGraphNodeJobSchema = z.object({
  entityType: z.enum(['note', 'dream']),
  entityId: z.string().uuid(),
  operation: z.enum(['upsert', 'delete']),
})

export const computeGraphEdgesJobSchema = z.object({
  entityType: z.enum(['note', 'dream']),
  entityId: z.string().uuid(),
})

export const listGraphNodesQuerySchema = z.object({
  type: z.enum(['note', 'dream']).optional(),
})
