import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import type { MultipartFile } from '@fastify/multipart'
import type { WeightPhoto as PrismaWeightPhoto } from '@prisma/client'
import type { WeightPhoto } from '@nexus/types'
import { z } from 'zod'
import { NexusError } from '../../lib/nexus-error.js'

// Mel, 2026-10-04 — progress photos, taken on the phone and kept there; a
// copy lands here so a new phone gets them back. Next to the voice notes'
// audio (uploads/ is a mounted, backed-up volume).
export const PHOTOS_DIR = join(process.cwd(), 'uploads', 'weight-photos')

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
}

const fieldsSchema = z.object({
  id: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  weightLogId: z.string().uuid().nullable().optional(),
})

function toApi(photo: PrismaWeightPhoto): WeightPhoto {
  return {
    id: photo.id,
    date: photo.date.toISOString().slice(0, 10),
    weightLogId: photo.weightLogId,
    createdAt: photo.createdAt.toISOString(),
  }
}

function fieldValue(file: MultipartFile, name: string): unknown {
  const field = file.fields[name]
  return field && !Array.isArray(field) && 'value' in field ? field.value : undefined
}

export default async function weightPhotosRoutes(fastify: FastifyInstance): Promise<void> {
  // The id, date and weigh-in fields come before the file in the stream (the
  // parser only has the fields sent before it). The phone's id: a retry after
  // a lost answer returns the photo already kept.
  fastify.post('/photos', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const file: MultipartFile | undefined = await req.file()
    if (!file) throw new NexusError('VALIDATION_ERROR', 400, 'A photo file is required')
    const fields = fieldsSchema.parse({
      id: fieldValue(file, 'id'),
      date: fieldValue(file, 'date'),
      weightLogId: fieldValue(file, 'weightLogId') || null,
    })
    const ext = EXTENSIONS[file.mimetype]
    if (!ext) throw new NexusError('VALIDATION_ERROR', 400, 'A JPEG, PNG or WebP photo is required')
    const existing = await fastify.prisma.weightPhoto.findUnique({ where: { id: fields.id } })
    if (existing) {
      if (existing.userId !== req.user.sub) throw new NexusError('FORBIDDEN', 403, 'Not your photo')
      await file.toBuffer()
      return reply.send({ data: toApi(existing), error: null })
    }
    const buffer = await file.toBuffer()
    await mkdir(PHOTOS_DIR, { recursive: true })
    const fileName = `${fields.id}${ext}`
    await writeFile(join(PHOTOS_DIR, fileName), buffer)
    const photo = await fastify.prisma.weightPhoto.create({
      data: {
        id: fields.id,
        userId: req.user.sub,
        date: new Date(`${fields.date}T00:00:00.000Z`),
        weightLogId: fields.weightLogId ?? null,
        fileName,
      },
    })
    return reply.send({ data: toApi(photo), error: null })
  })

  fastify.get('/photos', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const photos = await fastify.prisma.weightPhoto.findMany({
      where: { userId: req.user.sub },
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
    })
    return reply.send({ data: photos.map(toApi), error: null })
  })

  fastify.get<{ Params: { id: string } }>(
    '/photos/:id/file',
    { preHandler: [fastify.authenticate] },
    async (req, reply) => {
      const photo = await fastify.prisma.weightPhoto.findFirst({
        where: { id: req.params.id, userId: req.user.sub },
      })
      if (!photo) throw new NexusError('NOT_FOUND', 404, 'Photo not found')
      const buffer = await readFile(join(PHOTOS_DIR, photo.fileName)).catch(() => null)
      if (!buffer) throw new NexusError('NOT_FOUND', 404, 'Photo file missing')
      const type =
        Object.entries(EXTENSIONS).find(([, ext]) => photo.fileName.endsWith(ext))?.[0] ??
        'image/jpeg'
      return reply.type(type).send(buffer)
    },
  )

  fastify.delete<{ Params: { id: string } }>(
    '/photos/:id',
    { preHandler: [fastify.authenticate] },
    async (req, reply) => {
      const photo = await fastify.prisma.weightPhoto.findFirst({
        where: { id: req.params.id, userId: req.user.sub },
      })
      if (photo) {
        await fastify.prisma.weightPhoto.delete({ where: { id: photo.id } })
        await unlink(join(PHOTOS_DIR, photo.fileName)).catch(() => undefined)
      }
      return reply.send({ data: { deleted: true }, error: null })
    },
  )
}
