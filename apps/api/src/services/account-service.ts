import { readdir, unlink } from 'node:fs/promises'
import { extname, join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { NexusError } from '../lib/nexus-error.js'
import { verifyPassword } from '../lib/password.js'
import { firstUserId } from '../lib/day-keys.js'
import { UPLOADS_DIR } from '../lib/audio-uploads.js'
import { storedPath } from '../lib/stored-files.js'
import { PHOTOS_DIR } from '../routes/weight/photos.js'
import { EXERCISE_PHOTOS_DIR } from '../routes/exercises/photos.js'

// Mel, 2026-11-04 — « qu'en est-il de la suppression de compte et des données
// relatives ? RGPD » (the right to erasure): the account and everything it
// holds. In Postgres every row hangs on the user (onDelete: Cascade, checked:
// habit logs through their habit); outside it, the graph's nodes (userId), the
// voice notes (uploads/audio[/failed|empty]/<noteId>.<ext>), the weighing and
// exercise photos and the files passed through NEXUS. The password is asked again, and
// the owner's account (the first one: Mel's) can't be deleted from the app.
export async function deleteAccount(
  fastify: FastifyInstance,
  userId: string,
  password: string,
): Promise<void> {
  const { prisma } = fastify
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  })
  if (!user) throw new NexusError('NOT_FOUND', 404, 'No such account')
  if (!(await verifyPassword(password, user.passwordHash))) {
    throw new NexusError('WRONG_PASSWORD', 403, 'Wrong password')
  }
  if ((await firstUserId(prisma)) === userId) {
    throw new NexusError('OWNER_ACCOUNT', 409, 'The owner account cannot be deleted from the app')
  }

  // The files, listed before their rows go.
  const [notes, photos, exercisePhotos, files] = await Promise.all([
    prisma.note.findMany({ where: { userId }, select: { id: true } }),
    prisma.weightPhoto.findMany({ where: { userId }, select: { fileName: true } }),
    prisma.exercisePhoto.findMany({ where: { userId }, select: { fileName: true } }),
    prisma.storedFile.findMany({ where: { userId }, select: { id: true, name: true } }),
  ])

  const session = fastify.neo4j.session()
  try {
    await session.run('MATCH (n:Node {userId: $userId}) DETACH DELETE n', { userId })
  } finally {
    await session.close()
  }
  await prisma.user.delete({ where: { id: userId } })
  await fastify.redis.del(`refresh:${userId}`)

  const paths = [
    ...(await audioFiles(new Set(notes.map((note) => note.id)))),
    ...photos.map((photo) => join(PHOTOS_DIR, photo.fileName)),
    ...exercisePhotos.map((photo) => join(EXERCISE_PHOTOS_DIR, photo.fileName)),
    ...files.map((file) => storedPath(file.id, file.name)),
  ]
  await Promise.all(paths.map((path) => unlink(path).catch(() => undefined)))
}

// The voice notes of these notes: <noteId>.<ext>, at the top or one folder down.
async function audioFiles(noteIds: Set<string>): Promise<string[]> {
  if (noteIds.size === 0) return []
  const found: string[] = []
  const entries = await readdir(UPLOADS_DIR, { withFileTypes: true }).catch(() => [])
  for (const entry of entries) {
    if (entry.isDirectory()) {
      const inner = await readdir(join(UPLOADS_DIR, entry.name)).catch(() => [] as string[])
      for (const name of inner) {
        if (noteIds.has(name.slice(0, name.length - extname(name).length))) {
          found.push(join(UPLOADS_DIR, entry.name, name))
        }
      }
    } else if (noteIds.has(entry.name.slice(0, entry.name.length - extname(entry.name).length))) {
      found.push(join(UPLOADS_DIR, entry.name))
    }
  }
  return found
}
