import type { FastifyInstance } from 'fastify'
import { Prisma, type WeightReview as PrismaWeightReview } from '@prisma/client'
import { addDays, inAppLocale, personalize, type AppLocale, type WeightReview } from '@nexus/types'
import { userAppLocale, userFirstName } from '../lib/user-name.js'
import { NexusError } from '../lib/nexus-error.js'
import { analyzeWeeks, REVIEW_WEEKS, type WeightReviewAnalysis } from '../lib/weight-review.js'
import { generateJson } from './ai/llm-chat-service.js'
import * as energyService from './energy-service.js'
import { rebaseFromWeek } from './metabolism-service.js'

// Mel, 2026-10-04 — the Sunday review, made the first time the phone reaches
// the PC on or after a Sunday: one per week, kept (the AI is asked once).

const SUMMARY_TIMEOUT_MS = 30_000

const toDateKey = (date: Date) => date.toISOString().slice(0, 10)

// The last Sunday on or before `today`.
export function reviewWeekEnd(today: string): string {
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay()
  return addDays(today, -weekday)
}

function toApi(row: PrismaWeightReview): WeightReview {
  const analysis = row.analysis as unknown as WeightReviewAnalysis
  return {
    id: row.id,
    weekEnd: toDateKey(row.weekEnd),
    createdAt: row.createdAt.toISOString(),
    weeks: analysis.weeks,
    finding: analysis.finding,
    meanGapKcalPerDay: analysis.meanGapKcalPerDay,
    proposal: analysis.proposal,
    summary: row.summary,
    decision: row.decision === 'applied' || row.decision === 'dismissed' ? row.decision : null,
  }
}

const kcal = (value: number) => `${Math.abs(value).toLocaleString('fr-FR')} kcal`

// Plain words when the AI can't answer (Gemini's 503s happen).
export function fallbackSummary(analysis: WeightReviewAnalysis): string {
  const gap = analysis.meanGapKcalPerDay ?? 0
  const way =
    gap > 0
      ? 'plus vite que ce que tes calories annoncent'
      : 'moins vite que ce que tes calories annoncent'
  switch (analysis.finding) {
    case 'not-enough-data':
      return 'Pas encore assez de semaines lisibles : il faut au moins 4 jours de repas complets et 3 pesées par semaine, sur 3 semaines.'
    case 'none':
      return 'Ta balance suit ce que tes calories annoncent : rien à corriger cette semaine.'
    case 'metabolism':
      return `Depuis plusieurs semaines, ton poids évolue ${way} (environ ${kcal(gap)} par jour d'écart), quelle que soit ton activité. Ton métabolisme est sans doute ${gap > 0 ? 'plus haut' : 'plus bas'} que celui utilisé : passer de ${analysis.proposal!.fromKcal} à ${analysis.proposal!.toKcal} kcal recolle les calculs. À toi de décider.`
    case 'activity':
      return `Depuis plusieurs semaines, ton poids évolue ${way}, et l'écart suit ton activité : ce sont les calories de tes pas et séances qui sont ${gap > 0 ? 'sous-estimées' : 'surestimées'}, pas ton métabolisme.`
    case 'logging':
      return `Depuis plusieurs semaines, ton poids baisse moins vite que prévu (environ ${kcal(gap)} par jour d'écart), et tes week-ends ou certains jours sont saisis plus légèrement : des repas manquent probablement. Vérifie les extras, boissons et repas pris dehors.`
  }
}

const SYSTEM = `Tu es le coach nutrition de NEXUS, l'application personnelle de Mel. Écris en français, en tutoyant, 3 à 5 phrases, concret, chaleureux, sans jargon et sans culpabiliser.
Tu expliques le bilan du dimanche : l'écart entre l'évolution du poids prévue par les calories saisies et celle vue sur la balance, semaine par semaine, et la piste retenue.
N'utilise QUE les chiffres fournis, n'en invente aucun. "gapKcalPerDay" positif : Mel brûle plus que compté ; négatif : moins, ou des repas manquent.
Pistes : "metabolism" (proposer le nouveau métabolisme donné, Mel décide), "activity" (les calories de l'activité sont mal estimées), "logging" (des repas manquent probablement), "none" (rien à corriger), "not-enough-data" (dire ce qui manque : 4 jours de repas complets et 3 pesées par semaine).`

async function writeSummary(
  analysis: WeightReviewAnalysis,
  name: string | null,
  locale: AppLocale | null,
): Promise<string> {
  const answer = (await generateJson(
    `Bilan à expliquer (JSON) :\n${JSON.stringify(analysis)}`,
    // Mel, 2026-11-25: in the app's language.
    inAppLocale(personalize(SYSTEM, name), locale),
    { type: 'OBJECT', properties: { summary: { type: 'STRING' } }, required: ['summary'] },
    { timeoutMs: SUMMARY_TIMEOUT_MS, temperature: 0.4, claude: 'sonnet' },
  )) as { summary?: unknown }
  if (typeof answer.summary !== 'string' || answer.summary.trim().length < 20) {
    throw new Error('empty summary')
  }
  return answer.summary.trim()
}

export async function runReview(
  fastify: FastifyInstance,
  userId: string,
  today: string,
): Promise<WeightReview> {
  const weekEnd = reviewWeekEnd(today)
  const where = { userId_weekEnd: { userId, weekEnd: new Date(`${weekEnd}T00:00:00Z`) } }
  const existing = await fastify.prisma.weightReview.findUnique({ where })
  if (existing) return toApi(existing)

  // Once a week, before the analysis reads it: the metabolism follows the
  // week's mean weight (Mel, 2026-10-06). Never holds the review back.
  await rebaseFromWeek(fastify, userId, weekEnd).catch((err: unknown) => {
    fastify.log.warn({ err }, 'metabolism rebase failed')
  })

  // The weeks, and the 3 days after the last one that its weigh-ins read.
  const to = addDays(weekEnd, 3) < today ? addDays(weekEnd, 3) : today
  const estimate = await energyService.estimate(fastify, userId, { days: REVIEW_WEEKS * 7 + 6, to })
  const analysis = analyzeWeeks(estimate.days, estimate.calibration?.factor ?? 1, weekEnd)
  const summary =
    analysis.finding === 'not-enough-data'
      ? fallbackSummary(analysis)
      : await writeSummary(
          analysis,
          await userFirstName(fastify.prisma, userId),
          await userAppLocale(fastify.prisma, userId),
        ).catch(() =>
          fallbackSummary(analysis),
        )
  try {
    const row = await fastify.prisma.weightReview.create({
      data: {
        userId,
        weekEnd: new Date(`${weekEnd}T00:00:00Z`),
        analysis: analysis as unknown as Prisma.InputJsonValue,
        summary,
      },
    })
    return toApi(row)
  } catch (err) {
    // Two connections at once: the other one kept it.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return toApi(await fastify.prisma.weightReview.findUniqueOrThrow({ where }))
    }
    throw err
  }
}

export async function listReviews(
  fastify: FastifyInstance,
  userId: string,
): Promise<WeightReview[]> {
  const rows = await fastify.prisma.weightReview.findMany({
    where: { userId },
    orderBy: { weekEnd: 'desc' },
    take: 8,
  })
  return rows.map(toApi)
}

export async function decide(
  fastify: FastifyInstance,
  userId: string,
  id: string,
  decision: 'applied' | 'dismissed',
): Promise<WeightReview> {
  const row = await fastify.prisma.weightReview.findFirst({ where: { id, userId } })
  if (!row) throw new NexusError('NOT_FOUND', 404, 'Review not found')
  return toApi(await fastify.prisma.weightReview.update({ where: { id }, data: { decision } }))
}
