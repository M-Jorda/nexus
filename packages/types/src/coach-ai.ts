// Mel, 2026-10-12 — « hors-ligne du serveur, Gemini peut tout faire »: the
// coach's voice and the shape of its weekly review, shared by the PC (apps/api
// coach-service.ts, Claude) and the phone (apps/mobile src/ai/coach-here.ts,
// Gemini when the PC is away on Sunday).

export const COACH_INSTRUCTION = `Tu es le coach sportif de Mel dans son application NEXUS. Ton : motivant, énergique, tu tutoies Mel, phrases courtes, tu pousses Mel à se dépasser — mais toujours factuel : tu t'appuies UNIQUEMENT sur les chiffres fournis, sans rien inventer. Jamais de culpabilisation, pas d'emoji. Chaque conseil est concret et faisable dès demain. En français.`

export interface CoachReviewText {
  title: string
  wins: string[]
  improve: string
  tip: string
  motivation: string
}

export const COACH_REVIEW_SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    wins: { type: 'ARRAY', items: { type: 'STRING' } },
    improve: { type: 'STRING' },
    tip: { type: 'STRING' },
    motivation: { type: 'STRING' },
  },
  required: ['title', 'wins', 'improve', 'tip', 'motivation'],
}

const line = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text.length >= 1 && text.length <= max ? text : null
}

// The same limits as the PC's check (coach-service.ts reviewSchema): null
// when the answer doesn't fit.
export function parseCoachReview(value: unknown): CoachReviewText | null {
  const obj = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const wins = (Array.isArray(obj.wins) ? obj.wins : []).map((win) => line(win, 300))
  const title = line(obj.title, 120)
  const improve = line(obj.improve, 400)
  const tip = line(obj.tip, 400)
  const motivation = line(obj.motivation, 300)
  if (!title || !improve || !tip || !motivation) return null
  if (wins.length < 1 || wins.length > 3 || wins.some((win) => win === null)) return null
  return { title, wins: wins as string[], improve, tip, motivation }
}

// ── A trend alert, worded (the PC's daily check, the phone's away from it) ──

// Mel, 2026-10-12 — the phone words its own alerts with Gemini when the PC
// can't (the template text only when no AI answers), with the PC's prompt.
export const COACH_ALERT_SCHEMA = {
  type: 'OBJECT',
  properties: { title: { type: 'STRING' }, body: { type: 'STRING' } },
  required: ['title', 'body'],
}

export function trendAlertPrompt(
  trend: { kind: string; facts: Record<string, number | string> },
  guidance: string | null,
): string {
  return `Tendance détectée : ${trend.kind}. Chiffres : ${JSON.stringify(trend.facts)}.${
    guidance ? `\nConsigne pour cette tendance : ${guidance}` : ''
  }
Écris une alerte : title (court, percutant) et body (2 phrases max : le constat chiffré, puis un conseil concret).`
}

// The PC's limits (coach-service.ts phrasedSchema): null when it doesn't fit.
export function parseCoachAlert(value: unknown): { title: string; body: string } | null {
  const obj = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const title = line(obj.title, 120)
  const body = line(obj.body, 600)
  return title && body ? { title, body } : null
}

// The kinds the phone may raise itself and send to the PC (its trend rules).
export const PHONE_TREND_KINDS = [
  'protein_low',
  'calories_high',
  'no_workout',
  'weight_flat',
  'sleep_short',
  'sleep_deep_low',
  'spo2_low',
  'protein_in_deficit',
  'pace_fast',
  'plateau',
  'diet_break',
  'milestone_reached',
] as const

// ── The weekly review's own lines (shared by the PC's and the phone's) ──

const round500 = (value: number) => Math.round(value / 500) * 500

// Epic 22 (Eau) — the goal follows the practice: a week well above the
// step goal proposes raising it, well below proposes an easier one (at
// least 4 days of watch data; rounded to 500).
export function stepsAdjustmentOf(
  daySteps: ReadonlyArray<number | null>,
  goal: number,
): { stepsGoal: { from: number; to: number; average: number } } | null {
  const steps = daySteps.filter((value): value is number => value !== null && value > 0)
  if (steps.length < 4) return null
  const average = Math.round(steps.reduce((sum, value) => sum + value, 0) / steps.length)
  let to: number | null = null
  if (average >= goal * 1.15) to = round500(Math.min(average * 0.95, goal * 1.3))
  else if (average < goal * 0.7) to = Math.max(3000, round500(average * 1.1))
  return to !== null && to !== goal ? { stepsGoal: { from: goal, to, average } } : null
}

const PACE = { ahead: 'en avance', on_track: 'dans les temps', behind: 'en retard' } as const

// Le Feu: every project under way (Mel, 2026-10-10).
export function battleLineOf(
  battles: ReadonlyArray<{
    title: string
    daysLeft: number
    tasksDone: number
    tasksTotal: number
    pace: keyof typeof PACE | null
  }>,
): string | null {
  if (battles.length === 0) return null
  return `Projets en cours (Cap) : ${battles
    .map(
      (battle) =>
        `« ${battle.title} », J-${battle.daysLeft}, ${battle.tasksDone}/${battle.tasksTotal} étapes${battle.pace ? `, ${PACE[battle.pace]}` : ''}`,
    )
    .join(' ; ')}.`
}

// Le Vent: what was learnt elsewhere this week, by its sources.
export function ventLineOf(sources: ReadonlyArray<string>): string | null {
  if (sources.length === 0) return null
  const named = [...new Map(sources.map((source) => [source.trim().toLowerCase(), source.trim()])).values()].slice(
    0,
    5,
  )
  return `Appris ailleurs : ${sources.length} enseignement(s) d'autres sources cette semaine (${named.join(', ')}).`
}
