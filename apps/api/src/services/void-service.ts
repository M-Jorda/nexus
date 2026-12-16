import type { FastifyInstance } from 'fastify'
import type { PrismaClient, Retreat as PrismaRetreat } from '@prisma/client'
import { z } from 'zod'
import {
  OVERDUE_TASK_DAYS,
  PRUNE_KEEP_DAYS as KEEP_DAYS,
  STALE_TASK_DAYS,
  SOCLE_WINDOW_DAYS,
  buildPruneItems,
  personalize,
  promptName,
  type PruneAction,
  type PruneItem,
  type Retreat,
  type RetreatStats,
  type Void,
} from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import { userAppLocale, userFirstName } from '../lib/user-name.js'
import { inAppLocale } from '@nexus/types'
import { generateJson } from './ai/llm-chat-service.js'
import { DAY_MS as DAY, addDays, dayDate, firstUserId, parisDate } from '../lib/day-keys.js'

// Epic 25 — La Voie, le Vide (Musashi's Void scroll: what is beyond form,
// seen once the four rings are practised). Each month a retreat links them
// — Terre, Eau, Feu, Vent — and names one thing to let go; the let-go list
// suggests what no longer serves (Mel decides, nothing goes on its own).


export function previousMonth(today: string): string {
  const [y, m] = today.split('-').map(Number) as [number, number]
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}

function monthBounds(month: string): { start: string; next: string; days: number } {
  const [y, m] = month.split('-').map(Number) as [number, number]
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`
  const start = `${month}-01`
  return {
    start,
    next,
    days: Math.round((dayDate(next).getTime() - dayDate(start).getTime()) / DAY),
  }
}

function monthLabel(month: string): string {
  return dayDate(`${month}-01`).toLocaleDateString('fr-FR', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  })
}

export async function retreatStats(
  prisma: PrismaClient,
  userId: string,
  month: string,
): Promise<RetreatStats> {
  const { start, next, days } = monthBounds(month)
  const range = { gte: dayDate(start), lt: dayDate(next) }
  const socles = await prisma.habit.findMany({ where: { userId, socle: true, archived: false } })
  const [logs, examens, learnings, ventCards, battles, workouts] = await Promise.all([
    prisma.habitLog.findMany({
      where: { habitId: { in: socles.map((s) => s.id) }, completed: true, date: range },
      select: { habitId: true, date: true },
    }),
    prisma.examenLog.count({ where: { userId, date: range } }),
    prisma.card.count({ where: { userId, habitId: { not: null }, createdAt: range } }),
    prisma.card.findMany({
      where: { userId, source: { not: null }, createdAt: range },
      select: { source: true },
    }),
    prisma.battle.findMany({
      where: {
        userId,
        createdAt: { lt: dayDate(next) },
        OR: [{ status: 'active' }, { finishedAt: { gte: dayDate(start) } }],
      },
      include: { tasks: { select: { doneAt: true } } },
    }),
    prisma.workoutLog.count({
      where: {
        userId,
        date: range,
        exercises: { some: { sets: { some: { completedAt: { not: null } } } } },
      },
    }),
  ])
  // Full days: every required socle done (secondary ones only count for themselves).
  const required = new Set(socles.filter((socle) => socle.socleRequired).map((socle) => socle.id))
  const perDay = new Map<string, number>()
  for (const log of logs) {
    if (!required.has(log.habitId)) continue
    const key = log.date.toISOString().slice(0, 10)
    perDay.set(key, (perDay.get(key) ?? 0) + 1)
  }
  const schools = new Map<string, { name: string; count: number }>()
  for (const card of ventCards) {
    const key = card.source!.trim().toLowerCase()
    const school = schools.get(key) ?? { name: card.source!.trim(), count: 0 }
    school.count += 1
    schools.set(key, school)
  }
  return {
    month,
    socles: socles.map((socle) => {
      const from = parisDate(socle.createdAt) > start ? parisDate(socle.createdAt) : start
      const activeDays = Math.max(
        0,
        Math.round((dayDate(next).getTime() - dayDate(from).getTime()) / DAY),
      )
      return {
        name: socle.name,
        done: logs.filter((log) => log.habitId === socle.id).length,
        days: Math.min(days, activeDays),
      }
    }),
    fullDays:
      required.size === 0
        ? 0
        : [...perDay.values()].filter((count) => count >= required.size).length,
    examens,
    learnings,
    workouts,
    battles: battles.map((battle) => ({
      title: battle.title,
      status: battle.status as 'active' | 'won' | 'abandoned',
      deadline: battle.deadline.toISOString().slice(0, 10),
      tasksDone: battle.tasks.filter((task) => task.doneAt !== null).length,
      tasksTotal: battle.tasks.length,
    })),
    ventLessons: ventCards.length,
    schools: [...schools.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 5)
      .map((school) => school.name),
  }
}

// Mel, 2026-10-11 — no more of the five rings in what Mel reads: the
// retreat speaks Cap's words (objectifs, projets), the JSON keys stay.
const VOID_INSTRUCTION = `Tu écris la pause du mois de Mel dans NEXUS, un bilan calme du mois écoulé, en cinq parties : earth = ses objectifs du jour (la régularité) ; water = ce qui a été appris pour ces objectifs ; fire = ses projets ; wind = ce qui a été appris ailleurs (livres, vidéos, autres personnes) ; void = ce qui relie tout cela, l'intuition du mois. Ton : calme, sobre, direct, tu le tutoies. Tu t'appuies UNIQUEMENT sur les chiffres fournis, sans rien inventer. N'emploie jamais les mots Terre, Eau, Feu, Vent, Vide, Voie, Musashi, bataille ni socle : dis objectifs, projets, apprentissages. Pas d'emoji. En français.`

const contentSchema = z.object({
  title: z.string().trim().min(1).max(120),
  earth: z.string().trim().min(1).max(500),
  water: z.string().trim().min(1).max(500),
  fire: z.string().trim().min(1).max(500),
  wind: z.string().trim().min(1).max(500),
  void: z.string().trim().min(1).max(600),
  letGo: z.string().trim().min(1).max(300),
  intention: z.string().trim().min(1).max(300),
})
const CONTENT_SCHEMA = {
  type: 'OBJECT',
  properties: Object.fromEntries(
    ['title', 'earth', 'water', 'fire', 'wind', 'void', 'letGo', 'intention'].map((key) => [
      key,
      { type: 'STRING' },
    ]),
  ),
  required: ['title', 'earth', 'water', 'fire', 'wind', 'void', 'letGo', 'intention'],
}
type RetreatContent = z.output<typeof contentSchema>

function statsText(stats: RetreatStats): string {
  const socles =
    stats.socles.map((s) => `${s.name} ${s.done}/${s.days} j`).join(' ; ') || 'aucun objectif'
  const battles =
    stats.battles
      .map(
        (b) =>
          `« ${b.title} » (${b.status === 'won' ? 'réussi' : b.status === 'abandoned' ? 'abandonné' : `en cours, échéance ${b.deadline}`}, ${b.tasksDone}/${b.tasksTotal} étapes)`,
      )
      .join(' ; ') || 'aucun projet'
  return `Objectifs du jour : ${socles}. Jours complets : ${stats.fullDays}. Examens du soir : ${stats.examens}. Séances de sport : ${stats.workouts}.
Appris pour ces objectifs : ${stats.learnings} notion(s).
Projets — ${battles}.
Appris ailleurs : ${stats.ventLessons} enseignement(s)${stats.schools.length ? ` (${stats.schools.join(', ')})` : ''}.`
}

function templateRetreat(stats: RetreatStats): RetreatContent {
  const weakest = [...stats.socles]
    .filter((s) => s.days > 0)
    .sort((a, b) => a.done / a.days - b.done / b.days)[0]
  const battle = stats.battles[0]
  return {
    title: `Retraite de ${monthLabel(stats.month)}`,
    earth: `${stats.fullDays} jour${stats.fullDays > 1 ? 's' : ''} complet${stats.fullDays > 1 ? 's' : ''}, ${stats.examens} examen${stats.examens > 1 ? 's' : ''} du soir.`,
    water: `${stats.learnings} notion${stats.learnings > 1 ? 's' : ''} apprise${stats.learnings > 1 ? 's' : ''} pour tes objectifs.`,
    fire: battle
      ? `« ${battle.title} » : ${battle.tasksDone}/${battle.tasksTotal} étapes.`
      : 'Aucun projet ce mois-ci.',
    wind: `${stats.ventLessons} enseignement${stats.ventLessons > 1 ? 's' : ''} venu${stats.ventLessons > 1 ? 's' : ''} d'ailleurs.`,
    void: 'Regarde ce qui a tenu sans effort : c’est là que l’habitude est devenue naturelle.',
    letGo: weakest
      ? `Allège « ${weakest.name} » : garde sa version minimale.`
      : 'Ce qui ne te sert plus.',
    intention: 'Un objectif tenu chaque jour, sans exception.',
  }
}

export function toApiRetreat(retreat: PrismaRetreat): Retreat {
  const content = retreat.content as unknown as RetreatContent & { stats: RetreatStats }
  const { stats, ...text } = content
  return {
    id: retreat.id,
    month: retreat.month,
    ...text,
    stats,
    createdAt: retreat.createdAt.toISOString(),
  }
}

export async function runMonthlyRetreat(
  prisma: PrismaClient,
  now = new Date(),
  forUser?: string,
): Promise<'created' | 'exists' | 'no_user'> {
  const userId = forUser ?? (await firstUserId(prisma))
  if (!userId) return 'no_user'
  const month = previousMonth(parisDate(now))
  if (await prisma.retreat.findUnique({ where: { userId_month: { userId, month } } }))
    return 'exists'
  const stats = await retreatStats(prisma, userId, month)
  const name = await userFirstName(prisma, userId)
  const who = promptName(name)
  let content: RetreatContent
  try {
    content = contentSchema.parse(
      await generateJson(
        `Retraite du mois de ${monthLabel(month)}.
${statsText(stats)}

Écris la retraite : title (court, évocateur), earth, water, fire, wind (1 à 2 phrases chacun : ce que les chiffres de cet anneau disent), void (2 à 3 phrases : ce qui relie les quatre anneaux ce mois-ci, le fil que ${who} ne voit peut-être pas), letGo (une chose précise à laisser partir le mois prochain), intention (une intention simple pour le mois qui vient).`,
        // Mel, 2026-11-25: in the app's language.
        inAppLocale(personalize(VOID_INSTRUCTION, name), await userAppLocale(prisma, userId)),
        CONTENT_SCHEMA,
        { claude: 'sonnet' },
      ),
    )
  } catch {
    content = templateRetreat(stats)
  }
  await prisma.retreat.create({
    data: { userId, month, content: { ...content, stats } as unknown as object },
  })
  return 'created'
}

export async function pruneItems(
  prisma: PrismaClient,
  userId: string,
  now = new Date(),
): Promise<PruneItem[]> {
  const today = parisDate(now)
  const [keeps, socles, tasks] = await Promise.all([
    prisma.pruneKeep.findMany({
      where: { userId, until: { gt: now } },
      select: { entityType: true, entityId: true },
    }),
    prisma.habit.findMany({
      where: {
        userId,
        socle: true,
        archived: false,
        createdAt: { lte: dayDate(addDays(today, -SOCLE_WINDOW_DAYS)) },
      },
    }),
    prisma.task.findMany({
      where: {
        userId,
        doneAt: null,
        AND: [
          {
            OR: [
              { dueDate: null, createdAt: { lt: new Date(now.getTime() - STALE_TASK_DAYS * DAY) } },
              { dueDate: { lt: dayDate(addDays(today, -OVERDUE_TASK_DAYS)) } },
            ],
          },
          // A step of the battle under way is not dead weight.
          { OR: [{ battleId: null }, { battle: { status: { not: 'active' } } }] },
        ],
      },
      orderBy: { createdAt: 'asc' },
    }),
  ])
  const done = await prisma.habitLog.groupBy({
    by: ['habitId'],
    where: {
      habitId: { in: socles.map((s) => s.id) },
      completed: true,
      date: { gte: dayDate(addDays(today, -SOCLE_WINDOW_DAYS)), lt: dayDate(today) },
    },
    _count: { _all: true },
  })
  // Story 27.3: the list is the phone's own rule (@nexus/types voie-rules.ts).
  return buildPruneItems({
    today,
    now: now.getTime(),
    kept: new Set(keeps.map((keep) => `${keep.entityType}:${keep.entityId}`)),
    socles: socles.map((socle) => ({
      id: socle.id,
      name: socle.name,
      minimal: socle.minimal,
      createdDay: parisDate(socle.createdAt),
      doneDays: done.find((row) => row.habitId === socle.id)?._count._all ?? 0,
    })),
    tasks: tasks.map((task) => ({
      id: task.id,
      title: task.title,
      createdAt: task.createdAt.getTime(),
      dueDate: task.dueDate ? task.dueDate.toISOString().slice(0, 10) : null,
      // The query left out the battle's steps already.
      activeBattleStep: false,
    })),
  })
}

export async function prune(
  fastify: FastifyInstance,
  userId: string,
  input: { type: 'socle' | 'task'; id: string; action: PruneAction },
  now = new Date(),
): Promise<void> {
  const prisma = fastify.prisma as unknown as PrismaClient
  const allowed = input.type === 'socle' ? ['keep', 'archive'] : ['keep', 'done', 'delete']
  if (!allowed.includes(input.action))
    throw new NexusError('PRUNE_ACTION', 400, 'Action not allowed for this item')
  const owned =
    input.type === 'socle'
      ? await prisma.habit.findFirst({
          where: { id: input.id, userId, socle: true },
          select: { id: true },
        })
      : await prisma.task.findFirst({ where: { id: input.id, userId }, select: { id: true } })
  if (!owned) throw new NexusError('NOT_FOUND', 404, 'Item not found')
  if (input.action === 'keep') {
    const until = new Date(now.getTime() + KEEP_DAYS * DAY)
    await prisma.pruneKeep.upsert({
      where: { userId_entityType_entityId: { userId, entityType: input.type, entityId: input.id } },
      create: { userId, entityType: input.type, entityId: input.id, until },
      update: { until },
    })
  } else if (input.action === 'archive') {
    await prisma.habit.update({ where: { id: input.id }, data: { archived: true } })
  } else if (input.action === 'done') {
    await prisma.task.update({ where: { id: input.id }, data: { doneAt: now } })
  } else {
    await prisma.task.delete({ where: { id: input.id } })
  }
}

export async function getVoid(
  fastify: FastifyInstance,
  userId: string,
  now = new Date(),
): Promise<Void> {
  const prisma = fastify.prisma as unknown as PrismaClient
  const retreat = await prisma.retreat.findFirst({ where: { userId }, orderBy: { month: 'desc' } })
  return {
    retreat: retreat ? toApiRetreat(retreat) : null,
    prune: await pruneItems(prisma, userId, now),
  }
}
