import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import type { MultipartFile } from '@fastify/multipart'
import type { ExercisePhoto as PrismaExercisePhoto } from '@prisma/client'
import type { ExercisePhoto } from '@nexus/types'
import { z } from 'zod'
import { NexusError } from '../../lib/nexus-error.js'

// Story 30.4 — Mel's own photo of an exercise, taken on the phone and kept
// there; a copy lands here so a new phone gets it back. Same storage as the
// weigh-in photos (routes/weight/photos.ts). Never handed to an AI.
export const EXERCISE_PHOTOS_DIR = join(process.cwd(), 'uploads', 'exercise-photos')

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
}

const fieldsSchema = z.object({
  id: z.string().uuid(),
  exerciseId: z.string().uuid(),
})

function toApi(photo: PrismaExercisePhoto): ExercisePhoto {
  return {
    id: photo.id,
    exerciseId: photo.exerciseId,
    createdAt: photo.createdAt.toISOString(),
  }
}

function fieldValue(file: MultipartFile, name: string): unknown {
  const field = file.fields[name]
  return field && !Array.isArray(field) && 'value' in field ? field.value : undefined
}

const removeFile = (fileName: string) =>
  unlink(join(EXERCISE_PHOTOS_DIR, fileName)).catch(() => undefined)

export default async function exercisePhotosRoutes(fastify: FastifyInstance): Promise<void> {
  // The id and exercise fields come before the file in the stream. The phone's
  // id: a retry after a lost answer returns the photo already kept. One photo
  // per exercise: a new one replaces the previous one, row and file.
  fastify.post('/photos', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const file: MultipartFile | undefined = await req.file()
    if (!file) throw new NexusError('VALIDATION_ERROR', 400, 'A photo file is required')
    const fields = fieldsSchema.parse({
      id: fieldValue(file, 'id'),
      exerciseId: fieldValue(file, 'exerciseId'),
    })
    const ext = EXTENSIONS[file.mimetype]
    if (!ext) throw new NexusError('VALIDATION_ERROR', 400, 'A JPEG, PNG or WebP photo is required')
    const existing = await fastify.prisma.exercisePhoto.findUnique({ where: { id: fields.id } })
    if (existing) {
      if (existing.userId !== req.user.sub) throw new NexusError('FORBIDDEN', 403, 'Not your photo')
      await file.toBuffer()
      return reply.send({ data: toApi(existing), error: null })
    }
    const exercise = await fastify.prisma.exercise.findFirst({
      where: { id: fields.exerciseId, userId: req.user.sub },
      select: { id: true },
    })
    if (!exercise) throw new NexusError('EXERCISE_NOT_FOUND', 404, 'Exercise not found')
    const buffer = await file.toBuffer()
    await mkdir(EXERCISE_PHOTOS_DIR, { recursive: true })
    const fileName = `${fields.id}${ext}`
    await writeFile(join(EXERCISE_PHOTOS_DIR, fileName), buffer)
    let previous: PrismaExercisePhoto | null
    let photo: PrismaExercisePhoto
    try {
      previous = await fastify.prisma.exercisePhoto.findUnique({
        where: { exerciseId: exercise.id },
      })
      ;[, photo] = await fastify.prisma.$transaction([
        fastify.prisma.exercisePhoto.deleteMany({ where: { exerciseId: exercise.id } }),
        fastify.prisma.exercisePhoto.create({
          data: { id: fields.id, userId: req.user.sub, exerciseId: exercise.id, fileName },
        }),
      ])
    } catch (err) {
      // No orphan file — unless the same upload, sent twice at once, kept it.
      const owner = await fastify.prisma.exercisePhoto
        .findUnique({ where: { id: fields.id } })
        .catch(() => null)
      if (!owner) await removeFile(fileName)
      throw err
    }
    if (previous) await removeFile(previous.fileName)
    return reply.send({ data: toApi(photo), error: null })
  })

  fastify.get('/photos', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const photos = await fastify.prisma.exercisePhoto.findMany({
      where: { userId: req.user.sub },
      orderBy: { createdAt: 'asc' },
    })
    return reply.send({ data: photos.map(toApi), error: null })
  })

  fastify.get<{ Params: { id: string } }>(
    '/photos/:id/file',
    { preHandler: [fastify.authenticate] },
    async (req, reply) => {
      const photo = await fastify.prisma.exercisePhoto.findFirst({
        where: { id: req.params.id, userId: req.user.sub },
      })
      if (!photo) throw new NexusError('NOT_FOUND', 404, 'Photo not found')
      const buffer = await readFile(join(EXERCISE_PHOTOS_DIR, photo.fileName)).catch(() => null)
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
      const photo = await fastify.prisma.exercisePhoto.findFirst({
        where: { id: req.params.id, userId: req.user.sub },
      })
      if (photo) {
        await fastify.prisma.exercisePhoto.delete({ where: { id: photo.id } })
        await removeFile(photo.fileName)
      }
      return reply.send({ data: { deleted: true }, error: null })
    },
  )
}
