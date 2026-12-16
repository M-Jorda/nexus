import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import { addDays, withTargetsChange, type NutritionTargets, type PersonalInfo } from '@nexus/types'
import { rebaseMetabolism, weekMeanWeight } from '../lib/metabolism-rebase.js'

const toDateKey = (date: Date) => date.toISOString().slice(0, 10)

// The mean weight of the 7 days ending `to` (the day's last weigh-in each day).
export async function meanWeightOfWeek(
  fastify: FastifyInstance,
  userId: string,
  to: string,
): Promise<number | null> {
  const logs = await fastify.prisma.weightLog.findMany({
    where: {
      userId,
      source: { not: 'dismissed' },
      date: { gte: new Date(`${addDays(to, -6)}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) },
    },
    select: { date: true, weightKg: true, createdAt: true },
  })
  return weekMeanWeight(logs.map((log) => ({ ...log, date: toDateKey(log.date) })))
}

// Mel, 2026-10-06 — run with the Sunday review (once a week): the metabolism
// follows the week's mean weight, the deficit and the macro shares stay.
export async function rebaseFromWeek(
  fastify: FastifyInstance,
  userId: string,
  weekEnd: string,
): Promise<void> {
  const user = await fastify.prisma.user.findUnique({ where: { id: userId } })
  const info = user?.personalInfo as PersonalInfo | null | undefined
  if (!user || !info || info.bmrKcal == null) return
  const meanKg = await meanWeightOfWeek(fastify, userId, weekEnd)
  if (meanKg === null) return

  // Set before this existed: today's weight becomes its reference.
  if (info.bmrWeightKg == null) {
    await fastify.prisma.user.update({
      where: { id: userId },
      data: { personalInfo: { ...info, bmrWeightKg: meanKg } as unknown as Prisma.InputJsonValue },
    })
    return
  }

  const result = rebaseMetabolism(
    {
      bmrKcal: info.bmrKcal,
      bmrWeightKg: info.bmrWeightKg,
      dailyDeficitKcal: info.dailyDeficitKcal ?? null,
      targets: (user.nutritionTargets as NutritionTargets | null) ?? null,
    },
    meanKg,
  )
  if (!result) return
  await fastify.prisma.user.update({
    where: { id: userId },
    data: {
      personalInfo: {
        ...info,
        bmrKcal: result.bmrKcal,
        bmrWeightKg: result.bmrWeightKg,
        // Mel, 2026-12-03: the week reviewed keeps the goal it had.
        ...(result.targets && {
          targetsHistory: withTargetsChange(
            info.targetsHistory,
            (user.nutritionTargets as NutritionTargets | null) ?? null,
            result.targets,
            addDays(weekEnd, 1),
          ),
        }),
      } as unknown as Prisma.InputJsonValue,
      ...(result.targets && {
        nutritionTargets: result.targets as unknown as Prisma.InputJsonValue,
      }),
    },
  })
}
