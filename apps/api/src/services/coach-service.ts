import {
  COACH_ALERT_SCHEMA,
  COACH_INSTRUCTION as SHARED_COACH_INSTRUCTION,
  COACH_REVIEW_SCHEMA,
  stepsAdjustmentOf,
  trendAlertPrompt,
} from '@nexus/types'
import type { FastifyInstance } from 'fastify'
import type {
  CoachAlert as PrismaAlert,
  PrismaClient,
  WeeklyReview as PrismaReview,
} from '@prisma/client'
import { z } from 'zod'
import {
  personalize,
  prioritiesLineOf,
  prioritiesOfWeek,
  promptName,
  type Coach,
  type CoachAlert,
  type CoachAlertKind,
  type PersonalInfo,
  type WeeklyReview,
} from '@nexus/types'
import { userAppLocale, userFirstName } from '../lib/user-name.js'
import { inAppLocale, type AppLocale } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import { generateJson } from './ai/llm-chat-service.js'
import {
  detectTrends,
  templateAlert,
  trendGuidance,
  WEIGHT_CONTEXT_DAYS,
  type Trend,
} from './coach-trends.js'
import { formatHealthContext, loadHealthData } from './health-context-service.js'
import { estimate } from './energy-service.js'
import { weekStats } from './practice-service.js'
import { battleLine } from './battle-service.js'
import { ventLine } from './vent-service.js'
import { firstUserId, mondayOf, parisDate } from '../lib/day-keys.js'

// Epic 20 — the coach (FR-44 … FR-46). Mel, 2026-09-25: weekly review,
// trend alerts, notes ↔ health links; tone "coach sportif motivant".

const COOLDOWN_DAYS = 7
const ALERT_WINDOW_DAYS = 14
const REVIEW_WINDOW_DAYS = 7

// Mel, 2026-10-12: shared with the phone's review (@nexus/types coach-ai.ts).
const COACH_INSTRUCTION = SHARED_COACH_INSTRUCTION

const phrasedSchema = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(600),
})
const PHRASE_SCHEMA = COACH_ALERT_SCHEMA

async function phrase(
  trend: Trend,
  name: string | null,
  locale: AppLocale | null,
): Promise<{ title: string; body: string }> {
  try {
    // Mel, 2026-10-12: the prompt shared with the phone's (@nexus/types coach-ai.ts).
    const guidance = trendGuidance(trend.kind)
    const raw = await generateJson(
      trendAlertPrompt(trend, guidance ? personalize(guidance, name) : null),
      // Mel, 2026-11-25: in the app's language.
      inAppLocale(personalize(COACH_INSTRUCTION, name), locale),
      PHRASE_SCHEMA,
      // Mel, 2026-10-12: Claude when the PC has it, Gemini otherwise.
      { claude: 'sonnet' },
    )
    return phrasedSchema.parse(raw)
  } catch {
    return templateAlert(trend)
  }
}

// Each recent day's activity, as the Nutrition screen adds it to the goal,
// and what the weight coach reads (Mel, 2026-10-04): 12 weeks of the
// estimate, the dated milestones, the evening energy ratings. Empty when the
// profile can't be estimated (no height, birth date or weigh-in).
async function weightContext(prisma: PrismaClient, userId: string, today: string) {
  const [{ days }, user, ratings] = await Promise.all([
    estimate({ prisma }, userId, { days: WEIGHT_CONTEXT_DAYS, to: today }),
    prisma.user.findUnique({ where: { id: userId }, select: { personalInfo: true } }),
    prisma.energyRating.findMany({
      where: {
        userId,
        date: { gte: new Date(Date.parse(`${today}T00:00:00Z`) - 35 * 86_400_000) },
      },
    }),
  ])
  const info = (user?.personalInfo as PersonalInfo | null) ?? null
  const goals = info?.weightGoals?.length
    ? info.weightGoals
    : info?.targetWeightKg != null
      ? [{ weightKg: info.targetWeightKg, date: info.targetWeightDate ?? today }]
      : []
  return {
    activity: new Map(days.map((day) => [day.date, day.activityKcal])),
    context: {
      energy: days,
      goals,
      ratings: ratings.map((row) => ({
        date: row.date.toISOString().slice(0, 10),
        rating: row.rating,
      })),
    },
  }
}

// FR-45 — daily at 12:00 (Paris). Returns the alerts raised.
export async function runTrendCheck(
  prisma: PrismaClient,
  now = new Date(),
  forUser?: string,
): Promise<number> {
  const userId = forUser ?? (await firstUserId(prisma))
  if (!userId) return 0
  const today = parisDate(now)
  const { activity, context } = await weightContext(prisma, userId, today)
  const trends = detectTrends(await loadHealthData(prisma, userId, now), today, activity, context)
  const since = new Date(now.getTime() - COOLDOWN_DAYS * 86_400_000)
  const name = await userFirstName(prisma, userId)
  const locale = await userAppLocale(prisma, userId)
  let raised = 0
  for (const trend of trends) {
    const recent = await prisma.coachAlert.findFirst({
      where: { userId, kind: trend.kind, createdAt: { gte: since } },
    })
    if (recent) continue
    const { title, body } = await phrase(trend, name, locale)
    await prisma.coachAlert.create({ data: { userId, kind: trend.kind, day: today, title, body } })
    raised += 1
  }
  return raised
}

// FR-46 — only notes about the body go to the AI for this.
const BODY_WORDS =
  /\b(douleurs?|mal|genoux?|dos|epaules?|nuque|poignets?|chevilles?|hanches?|courbatures?|blessures?|blesse|fatigue|fatiguee?|creve|epuise|faim|fringale|sommeil|insomnie|dormi|energie|essouffle|crampes?)\b/

export function mentionsBody(content: string): boolean {
  return BODY_WORDS.test(
    content
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase(),
  )
}

const linkSchema = z.object({
  relevant: z.boolean(),
  title: z.string().trim().max(120).nullish(),
  body: z.string().trim().max(600).nullish(),
})

export async function linkNoteToHealth(
  prisma: PrismaClient,
  noteId: string,
  now = new Date(),
): Promise<boolean> {
  const note = await prisma.note.findUnique({
    where: { id: noteId },
    select: { id: true, userId: true, content: true },
  })
  if (!note || !mentionsBody(note.content)) return false
  if (await prisma.coachAlert.findFirst({ where: { sourceNoteId: noteId } })) return false
  const health = formatHealthContext(await loadHealthData(prisma, note.userId, now))
  const name = await userFirstName(prisma, note.userId)
  const locale = await userAppLocale(prisma, note.userId)
  const raw = await generateJson(
    `Note de ${promptName(name)} : « ${note.content} »

Ses données des dernières semaines :
${health || 'Aucune donnée santé.'}

Y a-t-il un lien utile entre cette note et ses séances ou ses repas (ex. une douleur après un type de séance, une fatigue liée au sommeil ou aux calories) ? Si oui : relevant = true, title court, body (2 phrases max : le lien chiffré, puis un conseil concret). Sinon relevant = false.`,
    inAppLocale(personalize(COACH_INSTRUCTION, name), locale),
    {
      type: 'OBJECT',
      properties: {
        relevant: { type: 'BOOLEAN' },
        title: { type: 'STRING', nullable: true },
        body: { type: 'STRING', nullable: true },
      },
      required: ['relevant'],
    },
    // Mel, 2026-10-12: Claude when the PC has it, Gemini otherwise.
    { claude: 'sonnet' },
  )
  const link = linkSchema.safeParse(raw)
  if (!link.success || !link.data.relevant || !link.data.title || !link.data.body) return false
  await prisma.coachAlert.create({
    data: {
      userId: note.userId,
      kind: 'note_link',
      day: parisDate(now),
      title: link.data.title,
      body: link.data.body,
      sourceNoteId: noteId,
    },
  })
  return true
}

const reviewSchema = z.object({
  title: z.string().trim().min(1).max(120),
  wins: z.array(z.string().trim().min(1).max(300)).min(1).max(3),
  improve: z.string().trim().min(1).max(400),
  tip: z.string().trim().min(1).max(400),
  motivation: z.string().trim().min(1).max(300),
})
const REVIEW_SCHEMA = COACH_REVIEW_SCHEMA

export async function runWeeklyReview(
  prisma: PrismaClient,
  now = new Date(),
  forUser?: string,
): Promise<'created' | 'exists' | 'no_user'> {
  const userId = forUser ?? (await firstUserId(prisma))
  if (!userId) return 'no_user'
  const weekStart = mondayOf(parisDate(now))
  const name = await userFirstName(prisma, userId)
  const locale = await userAppLocale(prisma, userId)
  if (await prisma.weeklyReview.findUnique({ where: { userId_weekStart: { userId, weekStart } } }))
    return 'exists'

  const since = new Date(`${weekStart}T00:00:00Z`)
  const sunday = new Date(since.getTime() + 6 * 86_400_000).toISOString().slice(0, 10)
  const [data, notes, doneTasks, practice, user] = await Promise.all([
    loadHealthData(prisma, userId, now),
    prisma.note.count({ where: { userId, createdAt: { gte: since } } }),
    prisma.task.findMany({
      where: { userId, doneAt: { gte: since } },
      select: { title: true },
      orderBy: { doneAt: 'asc' },
    }),
    weekStats(prisma, userId, weekStart, sunday),
    prisma.user.findUnique({ where: { id: userId }, select: { personalInfo: true } }),
  ])
  const tasksDone = doneTasks.length
  // Mel, 2026-10-17 — the coach reads the week's priorities (Cap) and says
  // where each one stands.
  const info = user?.personalInfo as PersonalInfo | null
  const nextMonday = new Date(since.getTime() + 7 * 86_400_000).toISOString().slice(0, 10)
  const priorities = prioritiesLineOf(
    promptName(name),
    prioritiesOfWeek(info, weekStart),
    doneTasks.map((task) => task.title),
    prioritiesOfWeek(info, nextMonday),
  )
  const inWeek = <T extends { date: Date }>(rows: T[]) => rows.filter((row) => row.date >= since)
  const week = {
    ...data,
    meals: inWeek(data.meals),
    workouts: inWeek(data.workouts),
    activity: inWeek(data.activity),
  }
  const context = formatHealthContext(week)
  const adjust = await stepsAdjustment(prisma, userId, week.activity)
  const battle = await battleLine(prisma, userId, now)
  const vent = await ventLine(prisma, userId, since)
  const workouts = week.workouts.filter((w) => w.exercises.some((e) => e.completedSets > 0)).length
  const stats = {
    workouts,
    notes,
    tasksDone,
    fullDays: practice.fullDays,
    examens: practice.examens,
    loggedDays: new Set(week.meals.map((m) => m.date.toISOString().slice(0, 10))).size,
  }

  let content: z.output<typeof reviewSchema>
  try {
    content = reviewSchema.parse(
      await generateJson(
        `Semaine du ${weekStart} au ${parisDate(now)}.
Séances faites : ${stats.workouts}. Jours de repas saisis : ${stats.loggedDays}. Notes dictées : ${stats.notes}. Tâches faites : ${stats.tasksDone}.${practice.socles > 0 ? ` Objectifs du jour (Cap) : ${stats.fullDays} jour(s) complet(s) sur 7 (tous les objectifs faits), ${stats.examens} examen(s) du soir.` : ''}
${priorities ? `${priorities}\n` : ''}${adjust ? `Réglage proposé (objectifs du jour) : objectif de pas ${adjust.stepsGoal.from} → ${adjust.stepsGoal.to} (moyenne de la semaine ${adjust.stepsGoal.average}). Mentionne-le dans tip.\n` : ''}${battle ? `${battle} Parle-en dans improve ou tip.\n` : ''}${vent ? `${vent}\n` : ''}Données (pesées sur 8 semaines pour la tendance) :
${context || 'Aucune donnée santé.'}

Écris le bilan de la semaine : title (accrocheur), wins (2 à 3 réussites chiffrées), improve (1 point à travailler, chiffré), tip (1 conseil concret pour la semaine prochaine), motivation (1 phrase qui donne envie d'attaquer la semaine).`,
        inAppLocale(personalize(COACH_INSTRUCTION, name), locale),
        REVIEW_SCHEMA,
        { claude: 'sonnet' },
      ),
    )
  } catch {
    content = {
      title: 'Ton bilan de la semaine',
      wins: [
        `${stats.workouts} séance${stats.workouts > 1 ? 's' : ''} faite${stats.workouts > 1 ? 's' : ''} cette semaine.`,
        `${stats.loggedDays} jour${stats.loggedDays > 1 ? 's' : ''} de repas suivis, ${stats.notes} note${stats.notes > 1 ? 's' : ''} dictée${stats.notes > 1 ? 's' : ''}.`,
      ],
      improve: 'Garde le rythme sur tes repas et tes séances : la régularité paie.',
      tip: 'Planifie dès ce soir tes séances de la semaine dans le calendrier.',
      motivation: 'Nouvelle semaine, nouveaux records : on y va !',
    }
  }
  await prisma.weeklyReview.create({
    data: { userId, weekStart, content: { ...content, adjust, stats } },
  })
  return 'created'
}

function toApiAlert(alert: PrismaAlert): CoachAlert {
  return {
    id: alert.id,
    kind: alert.kind as CoachAlertKind,
    title: alert.title,
    body: alert.body,
    sourceNoteId: alert.sourceNoteId,
    createdAt: alert.createdAt.toISOString(),
  }
}

// Epic 22 (Eau) — the goal follows the practice (the rule shared with the
// phone's review since 2026-10-12: @nexus/types stepsAdjustmentOf).
export async function stepsAdjustment(
  prisma: PrismaClient,
  userId: string,
  activity: Array<{ steps: number | null }>,
): Promise<NonNullable<WeeklyReview['adjust']> | null> {
  if (activity.filter((row) => row.steps !== null && row.steps > 0).length < 4) return null
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { personalInfo: true },
  })
  const from = (user?.personalInfo as { stepsGoal?: number | null } | null)?.stepsGoal ?? 10_000
  return stepsAdjustmentOf(
    activity.map((row) => row.steps),
    from,
  )
}

// Mel, 2026-10-12 — the trends the phone raised away from the PC, sent on
// its return: kept under the phone's ids (a second send changes nothing),
// so the PC's own check (one kind a week) doesn't raise them again.
export async function recordPhoneAlerts(
  fastify: FastifyInstance,
  userId: string,
  alerts: Array<{ id: string; kind: string; day: string; title: string; body: string; dismissed: boolean }>,
): Promise<number> {
  let kept = 0
  for (const alert of alerts) {
    const existing = await fastify.prisma.coachAlert.findUnique({ where: { id: alert.id }, select: { userId: true } })
    if (existing && existing.userId !== userId) continue
    await fastify.prisma.coachAlert.upsert({
      where: { id: alert.id },
      create: {
        id: alert.id,
        userId,
        kind: alert.kind,
        day: alert.day,
        title: alert.title,
        body: alert.body,
        createdAt: new Date(`${alert.day}T12:00:00Z`),
        ...(alert.dismissed && { dismissedAt: new Date() }),
      },
      update: alert.dismissed ? { dismissedAt: new Date() } : {},
    })
    kept += 1
  }
  return kept
}

function toApiReview(review: PrismaReview): WeeklyReview {
  const content = review.content as unknown as Omit<WeeklyReview, 'id' | 'weekStart' | 'createdAt'>
  return {
    id: review.id,
    weekStart: review.weekStart,
    title: content.title,
    wins: content.wins,
    improve: content.improve,
    tip: content.tip,
    motivation: content.motivation,
    adjust: content.adjust ?? null,
    createdAt: review.createdAt.toISOString(),
  }
}

export async function getCoach(
  fastify: FastifyInstance,
  userId: string,
  now = new Date(),
): Promise<Coach> {
  const [review, alerts, battles] = await Promise.all([
    fastify.prisma.weeklyReview.findFirst({
      where: {
        userId,
        createdAt: { gte: new Date(now.getTime() - REVIEW_WINDOW_DAYS * 86_400_000) },
      },
      orderBy: { createdAt: 'desc' },
    }),
    fastify.prisma.coachAlert.findMany({
      where: {
        userId,
        dismissedAt: null,
        createdAt: { gte: new Date(now.getTime() - ALERT_WINDOW_DAYS * 86_400_000) },
      },
      orderBy: { createdAt: 'desc' },
    }),
    fastify.prisma.battle.findMany({ where: { userId, status: 'active' }, select: { title: true } }),
  ])
  // Mel, 2026-10-11 — a deleted project was still « en retard » on Regard:
  // a project's alert (« … : <title> ») shows only while that project runs.
  const live = (alert: (typeof alerts)[number]): boolean =>
    alert.kind !== 'battle' || battles.some((battle) => alert.title.endsWith(`: ${battle.title}`))
  return {
    review: review ? toApiReview(review) : null,
    alerts: alerts.filter(live).map(toApiAlert),
  }
}

export async function getReview(
  fastify: FastifyInstance,
  userId: string,
  id: string,
): Promise<WeeklyReview> {
  const review = await fastify.prisma.weeklyReview.findFirst({ where: { id, userId } })
  if (!review) throw new NexusError('REVIEW_NOT_FOUND', 404, 'Review not found')
  return toApiReview(review)
}

export async function dismissAlert(
  fastify: FastifyInstance,
  userId: string,
  id: string,
): Promise<void> {
  const result = await fastify.prisma.coachAlert.updateMany({
    where: { id, userId },
    data: { dismissedAt: new Date() },
  })
  if (result.count === 0) throw new NexusError('ALERT_NOT_FOUND', 404, 'Alert not found')
}
