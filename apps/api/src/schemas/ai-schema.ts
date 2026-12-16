import { z } from 'zod'

export const transcribeRequestSchema = z.object({
  noteId: z.string().uuid(),
})


// Validates a `transcribe-audio` BullMQ job's payload before the worker acts
// on it — architecture.md: "Workers must validate job data against these
// types before processing." Field shape mirrors packages/types/src/jobs.ts's
// `TranscribeAudioJob`.
export const transcribeAudioJobSchema = z.object({
  noteId: z.string().uuid(),
  audioPath: z.string().min(1),
  userId: z.string().uuid(),
})
