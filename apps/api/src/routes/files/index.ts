import type { FastifyInstance } from 'fastify'
import type { MultipartFile } from '@fastify/multipart'
import { z } from 'zod'
import { NexusError } from '../../lib/nexus-error.js'
import { fileBytes, listFiles, saveFile } from '../../services/file-service.js'

// Mel, 2026-10-12 — the files passed through NEXUS (the phone's, the web
// page's): kept on the PC, read by the AI, listed and fetched from both.

function field(data: MultipartFile, name: string): string | undefined {
  const value = data.fields[name] as { value?: unknown } | undefined
  return typeof value?.value === 'string' && value.value ? value.value : undefined
}

const idSchema = z.string().uuid()

export default async function filesRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get('/', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const prisma = fastify.prisma as never
    return reply.send({ data: await listFiles(prisma, req.user.sub), error: null })
  })

  // Multipart, the fields before the file (as /ai/transcribe): `id` (the
  // phone's, so a retry keeps one copy), `noteId` (read on the phone
  // already), `source` ('phone' | 'web').
  fastify.post('/', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const data: MultipartFile | undefined = await req.file()
    if (!data) throw new NexusError('VALIDATION_ERROR', 400, 'A file is required')
    const id = field(data, 'id')
    const noteId = field(data, 'noteId')
    const bytes = await data.toBuffer()
    const saved = await saveFile(fastify.prisma as never, {
      userId: req.user.sub,
      ...(id && { id: idSchema.parse(id) }),
      name: data.filename || 'fichier',
      mimeType: data.mimetype || 'application/octet-stream',
      bytes,
      source: field(data, 'source') === 'phone' ? 'phone' : 'web',
      noteId: noteId ? idSchema.parse(noteId) : null,
    })
    return reply.send({ data: saved, error: null })
  })

  fastify.get('/:id/download', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const id = idSchema.parse((req.params as { id: string }).id)
    const { file, bytes } = await fileBytes(fastify.prisma as never, req.user.sub, id)
    return reply
      .header('content-type', file.mimeType)
      .header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`)
      .send(bytes)
  })
}
