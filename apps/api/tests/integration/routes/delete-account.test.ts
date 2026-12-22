import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadRealEnv } from '../../load-real-env.js'

loadRealEnv()
// Never the real files folder.
const dir = await mkdtemp(join(tmpdir(), 'nexus-files-'))
process.env.NEXUS_FILES_DIR = dir

// Mel, 2026-11-04 — « Supprimer mon compte » (RGPD).
describe('deleting one’s account (integration, real Postgres)', () => {
  let app: FastifyInstance
  const ids: string[] = []
  let ip = 0
  const remove = (token: string, password: string) =>
    app.inject({
      method: 'DELETE',
      url: '/api/v1/users/me',
      headers: { authorization: `Bearer ${token}` },
      payload: { password },
      remoteAddress: `10.7.6.${(ip += 1)}`,
    })

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    app = buildApp()
    await app.ready()
  })

  afterAll(async () => {
    await app.prisma.user.deleteMany({ where: { id: { in: ids } } })
    await app.close()
    await rm(dir, { recursive: true, force: true })
  })

  it('asks the password, then removes the account, its rows and its files', async () => {
    const { hashPassword } = await import('../../../src/lib/password.js')
    const { storedPath } = await import('../../../src/lib/stored-files.js')
    // The first account is the owner and cannot be deleted: on an empty database
    // (CI), make sure the one deleted below is not the first.
    const owner = await app.prisma.user.create({
      data: { email: `test-owner-${randomUUID()}@example.com`, passwordHash: 'unused' },
    })
    ids.push(owner.id)
    const email = `test-delete-${randomUUID()}@example.com`
    const user = await app.prisma.user.create({
      data: { email, passwordHash: await hashPassword('un mot de passe long') },
    })
    ids.push(user.id)
    const date = new Date('2026-11-04')
    await app.prisma.mealEntry.create({
      data: {
        userId: user.id,
        date,
        mealType: 'lunch',
        food: 'Pomme',
        calories: 52,
        protein: 0.3,
        carbs: 14,
        fat: 0.2,
        quantity: 100,
        unit: 'g',
      },
    })
    await app.prisma.weightLog.create({ data: { userId: user.id, date, weightKg: 70 } })
    await app.prisma.xpEvent.create({
      data: {
        id: randomUUID(),
        userId: user.id,
        day: date,
        ring: 'terre',
        source: 'workout',
        sourceId: randomUUID(),
        amount: 40,
        proof: 'declared',
        rulesVersion: 1,
      },
    })
    await app.prisma.weeklyQuest.create({
      data: {
        id: randomUUID(),
        userId: user.id,
        weekStart: new Date('2026-12-07T00:00:00.000Z'),
        goals: [{ kind: 'sessions', target: 3, ring: 'terre' }],
      },
    })
    await app.prisma.chapter.create({
      data: {
        id: randomUUID(),
        userId: user.id,
        weekStart: new Date('2026-12-07T00:00:00.000Z'),
        text: 'Un chapitre.',
        origin: 'template',
        regionId: 'seuil',
        facts: {},
      },
    })
    const file = await app.prisma.storedFile.create({
      data: { userId: user.id, name: 'a.txt', mimeType: 'text/plain', size: 1, source: 'phone' },
    })
    const path = storedPath(file.id, file.name)
    expect(path.startsWith(dir)).toBe(true)
    await writeFile(path, 'x')
    const { EXERCISE_PHOTOS_DIR } = await import('../../../src/routes/exercises/photos.js')
    const exercise = await app.prisma.exercise.create({
      data: { userId: user.id, name: 'Muscle-up', nameKey: 'muscle-up', trackingType: 'BODYWEIGHT_REPS' },
    })
    const photoName = `${randomUUID()}.jpg`
    await app.prisma.exercisePhoto.create({
      data: { id: randomUUID(), userId: user.id, exerciseId: exercise.id, fileName: photoName },
    })
    await mkdir(EXERCISE_PHOTOS_DIR, { recursive: true })
    const photoPath = join(EXERCISE_PHOTOS_DIR, photoName)
    await writeFile(photoPath, 'x')
    const token = app.jwt.sign({ sub: user.id, type: 'access' })

    const wrong = await remove(token, 'pas le bon')
    expect(wrong.statusCode).toBe(403)
    expect(wrong.json().error.code).toBe('WRONG_PASSWORD')
    expect(await app.prisma.user.count({ where: { id: user.id } })).toBe(1)

    const res = await remove(token, 'un mot de passe long')
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ data: { deleted: true }, error: null })
    expect(await app.prisma.user.count({ where: { id: user.id } })).toBe(0)
    expect(await app.prisma.mealEntry.count({ where: { userId: user.id } })).toBe(0)
    expect(await app.prisma.weightLog.count({ where: { userId: user.id } })).toBe(0)
    expect(await app.prisma.xpEvent.count({ where: { userId: user.id } })).toBe(0)
    expect(await app.prisma.weeklyQuest.count({ where: { userId: user.id } })).toBe(0)
    expect(await app.prisma.chapter.count({ where: { userId: user.id } })).toBe(0)
    expect(await app.prisma.storedFile.count({ where: { userId: user.id } })).toBe(0)
    await expect(stat(path)).rejects.toThrow()
    expect(await app.prisma.exercisePhoto.count({ where: { userId: user.id } })).toBe(0)
    await expect(stat(photoPath)).rejects.toThrow()

    // And the e-mail no longer signs in.
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, password: 'un mot de passe long' },
      remoteAddress: '10.7.6.200',
    })
    expect(login.statusCode).toBe(401)
  })
})
