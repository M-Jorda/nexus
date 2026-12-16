import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import type { User as PrismaUser } from '@prisma/client'
import { withTargetsChange, withWeekPriorities, type NutritionTargets, type PersonalInfo, type TrainingProfile, type UserProfile } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import { parisDate } from '../lib/day-keys.js'
import { meanWeightOfWeek } from './metabolism-service.js'
import type { UpdateNutritionTargetsInput, UpdatePersonalInfoInput } from '../schemas/user-schema.js'

function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025'
}

function toProfile(user: PrismaUser): UserProfile {
  return {
    id: user.id,
    email: user.email,
    nutritionTargets: (user.nutritionTargets as NutritionTargets | null) ?? null,
    personalInfo: (user.personalInfo as PersonalInfo | null) ?? null,
  }
}

async function findOrThrow(fastify: FastifyInstance, userId: string): Promise<PrismaUser> {
  const user = await fastify.prisma.user.findUnique({ where: { id: userId } })
  if (!user) {
    throw new NexusError('USER_NOT_FOUND', 404, 'User not found')
  }
  return user
}

export async function getMe(fastify: FastifyInstance, userId: string): Promise<UserProfile> {
  const user = await findOrThrow(fastify, userId)
  return toProfile(user)
}

export async function updateNutritionTargets(
  fastify: FastifyInstance,
  userId: string,
  body: UpdateNutritionTargetsInput,
): Promise<UserProfile> {
  const existing = await findOrThrow(fastify, userId)
  const { from, ...targets } = body
  // Mel, 2026-12-03: the goal left behind kept for the days it held.
  const info = (existing.personalInfo as PersonalInfo | null) ?? null
  const targetsHistory = withTargetsChange(
    info?.targetsHistory,
    (existing.nutritionTargets as NutritionTargets | null) ?? null,
    targets,
    from ?? parisDate(new Date()),
  )
  let user: PrismaUser
  try {
    user = await fastify.prisma.user.update({
      where: { id: userId },
      data: {
        nutritionTargets: targets,
        personalInfo: { ...(info ?? EMPTY_PERSONAL_INFO), targetsHistory } as unknown as Prisma.InputJsonValue,
      },
    })
  } catch (err) {
    if (isRecordNotFound(err)) {
      throw new NexusError('USER_NOT_FOUND', 404, 'User not found')
    }
    throw err
  }
  return toProfile(user)
}

const EMPTY_PERSONAL_INFO: PersonalInfo = {
  dateOfBirth: null,
  sex: null,
  heightCm: null,
  country: null,
  city: null,
  photoUrl: null,
  note: null,
  links: [],
  targetWeightKg: null,
  targetWeightDate: null,
}

// Story 30.3: a profile sent without the objectives (an older app) keeps the
// stored ones; an empty list removes them.
function withObjectivesKept(
  current: PersonalInfo,
  next: UpdatePersonalInfoInput['trainingProfile'],
): TrainingProfile | null {
  if (!next) return null
  const { objectives, ...profile } = next
  const kept = objectives ?? current.trainingProfile?.objectives
  return { ...profile, ...(kept && { objectives: kept }) }
}

export async function updatePersonalInfo(
  fastify: FastifyInstance,
  userId: string,
  body: UpdatePersonalInfoInput,
): Promise<UserProfile> {
  const existing = await findOrThrow(fastify, userId)
  const current = (existing.personalInfo as PersonalInfo | null) ?? EMPTY_PERSONAL_INFO

  // A shallow merge, not a replace — unlike nutritionTargets, this form is
  // filled in field-by-field over time (see updatePersonalInfoSchema's
  // comment), so an omitted field must keep its previously stored value.
  const merged: PersonalInfo = {
    ...current,
    ...(body.firstName !== undefined && { firstName: body.firstName }),
    ...(body.dateOfBirth !== undefined && { dateOfBirth: body.dateOfBirth }),
    ...(body.sex !== undefined && { sex: body.sex }),
    ...(body.heightCm !== undefined && { heightCm: body.heightCm }),
    ...(body.country !== undefined && { country: body.country }),
    ...(body.city !== undefined && { city: body.city }),
    ...(body.photoUrl !== undefined && { photoUrl: body.photoUrl }),
    ...(body.note !== undefined && { note: body.note }),
    ...(body.links !== undefined && { links: body.links }),
    ...(body.targetWeightKg !== undefined && { targetWeightKg: body.targetWeightKg }),
    ...(body.targetWeightDate !== undefined && { targetWeightDate: body.targetWeightDate }),
    ...(body.stepsGoal !== undefined && { stepsGoal: body.stepsGoal }),
    ...(body.bmrKcal !== undefined && { bmrKcal: body.bmrKcal }),
    // Mel, 2026-10-06: the weight it is set at, which the Sunday rebase
    // starts from (metabolism-service.ts).
    ...(body.bmrKcal !== undefined && {
      bmrWeightKg:
        body.bmrKcal === null
          ? null
          : ((await meanWeightOfWeek(fastify, userId, new Date().toISOString().slice(0, 10))) ??
            current.bmrWeightKg ??
            null),
    }),
    ...(body.dailyDeficitKcal !== undefined && { dailyDeficitKcal: body.dailyDeficitKcal }),
    ...(body.weightGoals !== undefined && { weightGoals: body.weightGoals }),
    ...(body.intakeOverrides !== undefined && { intakeOverrides: body.intakeOverrides }),
    ...(body.trainingProfile !== undefined && {
      trainingProfile: withObjectivesKept(current, body.trainingProfile),
    }),
    ...(body.appLocale !== undefined && { appLocale: body.appLocale }),
    // Mel, 2026-11-04: the saved supersets, replaced whole.
    ...(body.savedSupersets !== undefined && { savedSupersets: body.savedSupersets }),
    // Story 30.2: the sections and saved blocks, replaced whole.
    ...(body.sessionSections !== undefined && { sessionSections: body.sessionSections }),
    ...(body.savedBlocks !== undefined && { savedBlocks: body.savedBlocks }),
    // Mel, 2026-10-11 — the week's priorities were accepted, then dropped here.
    // Mel, 2026-10-17: the week before kept for the Sunday review.
    ...(body.weekPriorities !== undefined && withWeekPriorities(current, body.weekPriorities)),
  }

  let user: PrismaUser
  try {
    user = await fastify.prisma.user.update({
      where: { id: userId },
      data: { personalInfo: merged as unknown as Prisma.InputJsonValue },
    })
  } catch (err) {
    if (isRecordNotFound(err)) {
      throw new NexusError('USER_NOT_FOUND', 404, 'User not found')
    }
    throw err
  }
  return toProfile(user)
}
