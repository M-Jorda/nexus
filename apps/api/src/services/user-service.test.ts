import { describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { NexusError } from '../lib/nexus-error.js'
import { updatePersonalInfoSchema } from '../schemas/user-schema.js'
import * as userService from './user-service.js'

const USER_ID = '11111111-1111-4111-8111-111111111111'

interface FakeUser {
  id: string
  email: string
  passwordHash: string
  nutritionTargets: unknown
  personalInfo?: unknown
}

function makeFakeFastify(user: FakeUser | null): FastifyInstance {
  return {
    prisma: {
      user: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
          user && user.id === where.id ? { ...user } : null,
        ),
        update: vi.fn(async ({ data }: { data: Partial<FakeUser> }) => {
          if (!user) throw new Error('not found')
          Object.assign(user, data)
          return { ...user }
        }),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any
}

describe('user-service', () => {
  it('getMe returns the profile without the password hash', async () => {
    const fastify = makeFakeFastify({
      id: USER_ID,
      email: 'mel@example.com',
      passwordHash: 'secret-hash',
      nutritionTargets: null,
    })

    const profile = await userService.getMe(fastify, USER_ID)

    expect(profile).toEqual({
      id: USER_ID,
      email: 'mel@example.com',
      nutritionTargets: null,
      personalInfo: null,
    })
    expect(profile).not.toHaveProperty('passwordHash')
  })

  it('updateNutritionTargets stores and returns the new targets', async () => {
    const fastify = makeFakeFastify({
      id: USER_ID,
      email: 'mel@example.com',
      passwordHash: 'secret-hash',
      nutritionTargets: null,
    })

    const profile = await userService.updateNutritionTargets(fastify, USER_ID, {
      calories: 2000,
      protein: 150,
      carbs: 200,
      fat: 65,
    })

    expect(profile.nutritionTargets).toEqual({ calories: 2000, protein: 150, carbs: 200, fat: 65 })
  })

  it('throws USER_NOT_FOUND for an unknown user id', async () => {
    const fastify = makeFakeFastify(null)
    await expect(userService.getMe(fastify, USER_ID)).rejects.toThrow(NexusError)
  })

  it('updatePersonalInfo stores a first-time value with everything else null', async () => {
    const fastify = makeFakeFastify({
      id: USER_ID,
      email: 'mel@example.com',
      passwordHash: 'secret-hash',
      nutritionTargets: null,
      personalInfo: null,
    })

    const profile = await userService.updatePersonalInfo(fastify, USER_ID, { heightCm: 178 })

    expect(profile.personalInfo).toEqual({
      dateOfBirth: null,
      sex: null,
      heightCm: 178,
      country: null,
      city: null,
      photoUrl: null,
      note: null,
      links: [],
      targetWeightKg: null,
      targetWeightDate: null,
    })
  })

  it('updatePersonalInfo merges a partial update into the existing value instead of replacing it', async () => {
    const fastify = makeFakeFastify({
      id: USER_ID,
      email: 'mel@example.com',
      passwordHash: 'secret-hash',
      nutritionTargets: null,
      personalInfo: {
        dateOfBirth: '1990-05-01',
        sex: null,
        heightCm: 178,
        country: 'Spain',
        city: null,
        photoUrl: null,
        note: null,
        links: [],
        targetWeightKg: null,
        targetWeightDate: null,
      },
    })

    const profile = await userService.updatePersonalInfo(fastify, USER_ID, {
      targetWeightKg: 75,
      targetWeightDate: '2026-12-31',
    })

    expect(profile.personalInfo).toEqual({
      dateOfBirth: '1990-05-01',
      sex: null,
      heightCm: 178,
      country: 'Spain',
      city: null,
      photoUrl: null,
      note: null,
      links: [],
      targetWeightKg: 75,
      targetWeightDate: '2026-12-31',
    })
  })

  it('updatePersonalInfo clears a field when explicitly set to null', async () => {
    const fastify = makeFakeFastify({
      id: USER_ID,
      email: 'mel@example.com',
      passwordHash: 'secret-hash',
      nutritionTargets: null,
      personalInfo: {
        dateOfBirth: null,
        sex: null,
        heightCm: 178,
        country: null,
        city: null,
        photoUrl: null,
        note: null,
        links: [],
        targetWeightKg: 75,
        targetWeightDate: '2026-12-31',
      },
    })

    const profile = await userService.updatePersonalInfo(fastify, USER_ID, { targetWeightKg: null })

    expect(profile.personalInfo).toMatchObject({ targetWeightKg: null, targetWeightDate: '2026-12-31' })
  })

  // Mel, 2026-10-11: the week's priorities were accepted, then dropped.
  it('updatePersonalInfo stores the week priorities', async () => {
    const fastify = makeFakeFastify({
      id: USER_ID,
      email: 'mel@example.com',
      passwordHash: 'secret-hash',
      nutritionTargets: null,
      personalInfo: { heightCm: 178 },
    })
    const weekPriorities = { week: '2026-10-12', items: ['Cercle 6', 'Sport 3 fois', 'Dormir avant minuit'] }

    const profile = await userService.updatePersonalInfo(fastify, USER_ID, { weekPriorities })

    expect(profile.personalInfo).toMatchObject({ heightCm: 178, weekPriorities })
  })

  // Mel, 2026-11-04: supersets kept to bring into other sessions.
  it('updatePersonalInfo stores the saved supersets, valid by its schema', async () => {
    const fastify = makeFakeFastify({
      id: USER_ID,
      email: 'mel@example.com',
      passwordHash: 'secret-hash',
      nutritionTargets: null,
      personalInfo: { heightCm: 178 },
    })
    const set = { reps: 8, weightKg: 10, durationSec: null, distanceM: null, elevationM: null, variant: null }
    const savedSupersets = [
      {
        id: 'a1',
        name: 'Tractions + Dips',
        exercises: [
          { exerciseId: 'x1', restSeconds: 0, sets: [set, set] },
          { exerciseId: 'x2', restSeconds: 90, sets: [{ ...set, weightKg: null, variant: 'Tempo 3-2-1' }] },
        ],
      },
    ]
    const body = updatePersonalInfoSchema.parse({ savedSupersets })

    const profile = await userService.updatePersonalInfo(fastify, USER_ID, body)

    expect(profile.personalInfo).toMatchObject({ heightCm: 178, savedSupersets })
    expect(updatePersonalInfoSchema.safeParse({ savedSupersets: [{ ...savedSupersets[0], exercises: [] }] }).success).toBe(
      false,
    )
  })

  // Story 30.2: the sessions' parts and the saved blocks.
  it('updatePersonalInfo stores the sections and saved blocks, valid by their schema', async () => {
    const fastify = makeFakeFastify({
      id: USER_ID,
      email: 'mel@example.com',
      passwordHash: 'secret-hash',
      nutritionTargets: null,
      personalInfo: { heightCm: 178 },
    })
    const set = { reps: null, weightKg: null, durationSec: 30, distanceM: null, elevationM: null, variant: null }
    const sessionSections = [
      { id: 'warmup', name: '' },
      { id: 'grip', name: 'Poigne' },
    ]
    const savedBlocks = [
      {
        id: 'b1',
        name: 'Échauffement haut du corps',
        section: 'warmup',
        exercises: [{ exerciseId: 'x1', restSeconds: null, linked: false, sets: [set] }],
      },
    ]
    const body = updatePersonalInfoSchema.parse({ sessionSections, savedBlocks })

    const profile = await userService.updatePersonalInfo(fastify, USER_ID, body)

    expect(profile.personalInfo).toMatchObject({ heightCm: 178, sessionSections, savedBlocks })
    const refused = (value: unknown) => expect(updatePersonalInfoSchema.safeParse(value).success).toBe(false)
    refused({ sessionSections: [{ id: 'grip', name: '' }] })
    refused({
      sessionSections: [
        { id: 'main', name: '' },
        { id: 'main', name: 'x' },
      ],
    })
    refused({ savedBlocks: Array.from({ length: 51 }, () => savedBlocks[0]) })
    refused({ savedBlocks: [{ ...savedBlocks[0], exercises: [] }] })
  })

  // Story 30.3: the objectives live in the training profile.
  it('updatePersonalInfo keeps the objectives an older app does not send, and removes them on an empty list', async () => {
    const fastify = makeFakeFastify({
      id: USER_ID,
      email: 'mel@example.com',
      passwordHash: 'secret-hash',
      nutritionTargets: null,
      personalInfo: { heightCm: 178 },
    })
    const trainingProfile = {
      goals: ['skills'],
      level: 'intermediate',
      equipment: ['bodyweight'],
      place: 'home',
      minutes: 45,
      perWeek: 3,
      notes: null,
    }
    const objectives = [
      { id: 'o1', name: 'Handstand', kind: 'skill', today: 'contre le mur', target: null, checkedAt: '2026-12-08' },
    ]
    const save = async (profile: unknown) =>
      (
        await userService.updatePersonalInfo(
          fastify,
          USER_ID,
          updatePersonalInfoSchema.parse({ trainingProfile: profile }),
        )
      ).personalInfo?.trainingProfile

    expect(await save(trainingProfile)).toEqual(trainingProfile)
    expect(await save({ ...trainingProfile, objectives })).toEqual({ ...trainingProfile, objectives })
    expect(await save({ ...trainingProfile, minutes: 30 })).toEqual({ ...trainingProfile, minutes: 30, objectives })
    expect(await save({ ...trainingProfile, objectives: [] })).toEqual({ ...trainingProfile, objectives: [] })
    expect(await save(null)).toBeNull()

    const refused = (list: unknown) =>
      expect(
        updatePersonalInfoSchema.safeParse({ trainingProfile: { ...trainingProfile, objectives: list } }).success,
      ).toBe(false)
    refused(Array.from({ length: 13 }, () => objectives[0]))
    refused([{ ...objectives[0], kind: 'strength' }])
    refused([{ ...objectives[0], name: ' ' }])
    refused([{ ...objectives[0], checkedAt: 'hier' }])
  })

  // Mel, 2026-10-17: next week's written on Saturday keeps this week's for
  // the Sunday review.
  it('updatePersonalInfo keeps the week before when the next week priorities are written', async () => {
    const thisWeek = { week: '2026-10-12', items: ['Cercle 6'] }
    const fastify = makeFakeFastify({
      id: USER_ID,
      email: 'mel@example.com',
      passwordHash: 'secret-hash',
      nutritionTargets: null,
      personalInfo: { heightCm: 178, weekPriorities: thisWeek },
    })
    const nextWeek = { week: '2026-10-19', items: ['Finir le dossier'] }

    const profile = await userService.updatePersonalInfo(fastify, USER_ID, { weekPriorities: nextWeek })

    expect(profile.personalInfo).toMatchObject({ weekPriorities: nextWeek, previousWeekPriorities: thisWeek })
  })

  // Every field of the form reaches the stored value (two were dropped).
  it('updatePersonalInfo merges every field its schema accepts', async () => {
    const source = readFileSync(fileURLToPath(new URL('./user-service.ts', import.meta.url)), 'utf-8')
    const merged = new Set([...source.matchAll(/body\.(\w+) !== undefined/g)].map((match) => match[1]))
    const missing = Object.keys(updatePersonalInfoSchema.shape).filter((key) => !merged.has(key))
    expect(missing).toEqual([])
  })
})
