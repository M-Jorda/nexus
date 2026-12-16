import type { FastifyInstance } from 'fastify'
import type { Battle as PrismaBattle, PrismaClient, Task as PrismaTask } from '@prisma/client'
import { battleLineOf, type Battle, type BattlePace, type BattleStatus } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import { toApiTask } from './task-service.js'
import { DAY_MS as DAY, dayDate, daysBetween, firstUserId, parisDate } from '../lib/day-keys.js'

// Epic 23 — La Voie, le Feu (Musashi's Fire scroll: take the initiative).
// One battle at a time: an objective, a deadline, fought through its tasks.
// The pace compares the steps done with the time gone; the coach presses
// on at J-14, J-7, J-3, J-1 and when the battle falls behind.

const PACE_MARGIN = 0.15
const MILESTONES = [14, 7, 3, 1]
const BEHIND_COOLDOWN_DAYS = 5

const notFound = () => new NexusError('BATTLE_NOT_FOUND', 404, 'Battle not found')
type WithTasks = PrismaBattle & { tasks: PrismaTask[] }

function toApiBattle(battle: WithTasks, now = new Date()): Battle {
  const today = parisDate(now)
  const start = parisDate(battle.createdAt)
  const deadline = battle.deadline.toISOString().slice(0, 10)
  // Mel, 2026-10-10: the steps in the order Mel dragged them; the ones never
  // placed after, oldest first.
  const tasks = [...battle.tasks].sort(
    (a, b) =>
      (a.position ?? Infinity) - (b.position ?? Infinity) || a.createdAt.getTime() - b.createdAt.getTime(),
  )
  const done = tasks.filter((task) => task.doneAt !== null).length
  const span = Math.max(1, daysBetween(start, deadline))
  const elapsed = Math.min(1, Math.max(0, daysBetween(start, today) / span))
  const progress = tasks.length > 0 ? done / tasks.length : 0
  let pace: BattlePace | null = null
  if (battle.status === 'active' && tasks.length > 0) {
    pace =
      progress < elapsed - PACE_MARGIN
        ? 'behind'
        : progress > elapsed + PACE_MARGIN
          ? 'ahead'
          : 'on_track'
  }
  return {
    id: battle.id,
    title: battle.title,
    deadline,
    status: battle.status as BattleStatus,
    daysLeft: daysBetween(today, deadline),
    tasksTotal: tasks.length,
    tasksDone: done,
    progress,
    elapsed,
    pace,
    tasks: tasks.map(toApiTask),
    why: battle.why,
    reward: battle.reward,
    createdAt: battle.createdAt.toISOString(),
    finishedAt: battle.finishedAt?.toISOString() ?? null,
  }
}

// Every project under way, the nearest deadline first (Mel, 2026-10-10).
async function loadAllActive(prisma: PrismaClient, userId: string): Promise<WithTasks[]> {
  return prisma.battle.findMany({
    where: { userId, status: 'active' },
    include: { tasks: true },
    orderBy: { deadline: 'asc' },
  })
}

async function loadActive(prisma: PrismaClient, userId: string): Promise<WithTasks | null> {
  return prisma.battle.findFirst({
    where: { userId, status: 'active' },
    include: { tasks: true },
    orderBy: { createdAt: 'desc' },
  })
}

export async function getActive(
  fastify: FastifyInstance,
  userId: string,
  now = new Date(),
): Promise<Battle | null> {
  const battle = await loadActive(fastify.prisma as unknown as PrismaClient, userId)
  return battle ? toApiBattle(battle, now) : null
}

export async function list(fastify: FastifyInstance, userId: string): Promise<Battle[]> {
  const battles = await fastify.prisma.battle.findMany({
    where: { userId },
    include: { tasks: true },
    orderBy: { createdAt: 'desc' },
    take: 24,
  })
  return battles.map((battle) => toApiBattle(battle))
}

export async function create(
  fastify: FastifyInstance,
  userId: string,
  input: { title: string; deadline: string; steps?: string[] | undefined },
): Promise<Battle> {
  // Mel, 2026-10-10 — Cap, « Mes projets »: several at once.
  const battle = await fastify.prisma.battle.create({
    data: {
      userId,
      title: input.title,
      deadline: dayDate(input.deadline),
      tasks: { create: (input.steps ?? []).map((title) => ({ userId, title })) },
    },
    include: { tasks: true },
  })
  return toApiBattle(battle)
}

async function owned(fastify: FastifyInstance, userId: string, id: string): Promise<PrismaBattle> {
  const battle = await fastify.prisma.battle.findFirst({ where: { id, userId } })
  if (!battle) throw notFound()
  return battle
}

export async function update(
  fastify: FastifyInstance,
  userId: string,
  id: string,
  input: { title?: string | undefined; deadline?: string | undefined },
): Promise<Battle> {
  await owned(fastify, userId, id)
  const battle = await fastify.prisma.battle.update({
    where: { id },
    data: {
      ...(input.title !== undefined && { title: input.title }),
      ...(input.deadline !== undefined && { deadline: dayDate(input.deadline) }),
    },
    include: { tasks: true },
  })
  return toApiBattle(battle)
}

export async function finish(
  fastify: FastifyInstance,
  userId: string,
  id: string,
  status: 'won' | 'abandoned',
): Promise<Battle> {
  const current = await owned(fastify, userId, id)
  if (current.status !== 'active')
    throw new NexusError('BATTLE_FINISHED', 409, 'This battle is over')
  const battle = await fastify.prisma.battle.update({
    where: { id },
    data: { status, finishedAt: new Date() },
    include: { tasks: true },
  })
  return toApiBattle(battle)
}

// The coach's word on the battle (a CoachAlert "battle", notified by the
// phone like the others). At most one a day.
function battleAlert(
  battle: Battle,
): { title: string; body: string; reason: 'milestone' | 'behind' | 'overdue' } | null {
  const steps = `${battle.tasksDone}/${battle.tasksTotal} étape${battle.tasksTotal > 1 ? 's' : ''}`
  const next = battle.tasks.find((task) => !task.done)
  const nextLine = next
    ? ` Prochaine étape : ${next.title}.`
    : battle.tasksTotal === 0
      ? ' Découpe-la en étapes.'
      : ''
  if (battle.daysLeft < 0) {
    return {
      reason: 'overdue',
      title: `Échéance passée : ${battle.title}`,
      body: `${steps}. Victoire, ou on repousse l'échéance ? Décide aujourd'hui.`,
    }
  }
  if (MILESTONES.includes(battle.daysLeft)) {
    const when = battle.daysLeft === 1 ? 'Dernier jour demain' : `J-${battle.daysLeft}`
    return {
      reason: 'milestone',
      title: `${when} : ${battle.title}`,
      body: `${steps} faites.${nextLine} ${battle.pace === 'behind' ? 'Il faut accélérer : une étape aujourd’hui.' : 'Garde la cadence, tu tiens le bon bout !'}`,
    }
  }
  if (battle.pace === 'behind') {
    return {
      reason: 'behind',
      title: `Tu prends du retard : ${battle.title}`,
      body: `${steps} pour ${Math.round(battle.elapsed * 100)} % du temps écoulé.${nextLine} Attaque-la aujourd'hui !`,
    }
  }
  return null
}

export async function checkBattle(
  prisma: PrismaClient,
  now = new Date(),
  forUser?: string,
): Promise<boolean> {
  const userId = forUser ?? (await firstUserId(prisma))
  if (!userId) return false
  // Mel, 2026-10-10: every project, the most urgent first; still one alert a
  // day at most.
  const alerts = (await loadAllActive(prisma, userId))
    .map((active) => battleAlert(toApiBattle(active, now)))
    .filter((found): found is NonNullable<typeof found> => found !== null)
  const today = parisDate(now)
  for (const alert of alerts) {
    if (await raiseBattleAlert(prisma, userId, alert, today)) return true
  }
  return false
}

async function raiseBattleAlert(
  prisma: PrismaClient,
  userId: string,
  alert: NonNullable<ReturnType<typeof battleAlert>>,
  today: string,
): Promise<boolean> {
  // Paris days (YYYY-MM-DD compare as strings).
  const since =
    alert.reason === 'behind'
      ? new Date(dayDate(today).getTime() - BEHIND_COOLDOWN_DAYS * DAY).toISOString().slice(0, 10)
      : today
  const recent = await prisma.coachAlert.findFirst({
    where: { userId, kind: 'battle', day: { gte: since } },
  })
  if (recent) return false
  // Overdue: said once, not every day.
  if (
    alert.reason === 'overdue' &&
    (await prisma.coachAlert.findFirst({ where: { userId, kind: 'battle', title: alert.title } }))
  ) {
    return false
  }
  await prisma.coachAlert.create({
    data: { userId, kind: 'battle', day: today, title: alert.title, body: alert.body },
  })
  return true
}

// For the Sunday review.
export async function battleLine(
  prisma: PrismaClient,
  userId: string,
  now = new Date(),
): Promise<string | null> {
  // Mel, 2026-10-10: every project under way — the line shared with the
  // phone's review since 2026-10-12 (@nexus/types battleLineOf).
  return battleLineOf((await loadAllActive(prisma, userId)).map((active) => toApiBattle(active, now)))
}
