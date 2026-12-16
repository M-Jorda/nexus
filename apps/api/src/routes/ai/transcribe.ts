import { mkdir, writeFile, unlink } from 'node:fs/promises'
import { join, extname } from 'node:path'
import type { FastifyInstance } from 'fastify'
import type { MultipartFile } from '@fastify/multipart'
import { Prisma, type Note } from '@prisma/client'
import { transcribeRequestSchema } from '../../schemas/ai-schema.js'
import { NexusError } from '../../lib/nexus-error.js'
import { transcriptionQueue } from '../../workers/queue-registry.js'
import { UPLOADS_DIR } from '../../lib/audio-uploads.js'
import { markAppAnswer } from '../../lib/app-answer.js'

const DEFAULT_EXT = '.webm'

function isMultipartField(value: unknown): value is { value: unknown } {
  return typeof value === 'object' && value !== null && 'value' in value
}

function isUniqueConstraintViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
}

// A note id is only safe to reuse if it's still the in-flight placeholder
// from a genuine retry of *this* transcription — not an arbitrary note the
// caller happens to own. Reusing a completed note's id would silently
// overwrite its real content (tags/language/embedding left stale).
function assertReusable(existing: Note, userId: string): void {
  if (existing.userId !== userId || !existing.pendingTranscription) {
    throw new NexusError('NOTE_ID_CONFLICT', 409, 'This note id is already in use')
  }
}

export default async function transcribeRoute(fastify: FastifyInstance): Promise<void> {
  fastify.post('/transcribe', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const data: MultipartFile | undefined = await req.file()
    if (!data) {
      throw new NexusError('VALIDATION_ERROR', 400, 'An audio file is required')
    }

    // busboy only guarantees `data.fields` is fully populated for parts that
    // arrived before the file part in the multipart stream — clients must
    // append `noteId` before the audio file (documented for Stories 3.2/3.3).
    const noteIdField = data.fields.noteId
    const rawNoteId = isMultipartField(noteIdField) ? noteIdField.value : undefined
    if (rawNoteId === undefined) {
      throw new NexusError(
        'VALIDATION_ERROR',
        400,
        'noteId is required and must be sent as a field before the audio file in the multipart request',
      )
    }
    const { noteId } = transcribeRequestSchema.parse({ noteId: rawNoteId })
    // Mel, 2026-10-12: a dictation for the app itself (the Vent…), out of
    // the notes to sort from the start — sent before the file, like noteId.
    const forAppField = data.fields.forApp
    const forApp = isMultipartField(forAppField) && forAppField.value === '1'

    const buffer = await data.toBuffer()

    const existing = await fastify.prisma.note.findUnique({ where: { id: noteId } })
    let createdHere = false
    if (existing) {
      assertReusable(existing, req.user.sub)
    } else {
      try {
        await fastify.prisma.note.create({
          data: { id: noteId, userId: req.user.sub, content: '', tags: [], language: null, pendingTranscription: true },
        })
        createdHere = true
      } catch (err) {
        if (!isUniqueConstraintViolation(err)) {
          throw err
        }
        // Lost a create race against a concurrent request for the same
        // noteId — re-fetch and apply the same reuse rule as the `existing`
        // branch above rather than assuming the race winner is safe to build on.
        const raced = await fastify.prisma.note.findUnique({ where: { id: noteId } })
        if (!raced) {
          throw err
        }
        assertReusable(raced, req.user.sub)
      }
    }

    const ext = data.filename ? extname(data.filename) || DEFAULT_EXT : DEFAULT_EXT
    const audioPath = join(UPLOADS_DIR, `${noteId}${ext}`)

    try {
      await mkdir(UPLOADS_DIR, { recursive: true })
      await writeFile(audioPath, buffer)
      await transcriptionQueue.add(
        'transcribe-audio',
        { noteId, audioPath, userId: req.user.sub },
        { attempts: 5, backoff: { type: 'exponential', delay: 2000 } },
      )
    } catch (err) {
      // Don't leave a placeholder Note stuck at pendingTranscription: true
      // forever with no job ever going to process it. Only clean up a Note
      // this request created — a reused, already in-flight Note must survive
      // this failure so a legitimate client retry can still succeed.
      if (createdHere) {
        await fastify.prisma.note.delete({ where: { id: noteId } }).catch(() => undefined)
      }
      await unlink(audioPath).catch(() => undefined)
      throw err
    }
    if (forApp) await markAppAnswer(fastify.prisma, req.user.sub, noteId)

    return reply.send({ data: { noteId, status: 'queued' }, error: null })
  })
}
