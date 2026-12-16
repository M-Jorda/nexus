import type { CoachAlertKind, NutritionTargets } from './entities'
import { daysBetween } from './calendar'
import type { TargetsPeriod } from './nutrition-targets'

// Shared since Story 27.3: the API's daily check (coach-service.ts) and the
// phone's, away from the PC (template texts then).

// What the rules read (the API's health-context-service.ts loads it; the
// phone from its own tables). Dates are UTC midnights of calendar days.
export interface HealthData {
  targets: NutritionTargets | null
  // Mel, 2026-12-03: the goals left behind (nutrition-targets.ts) — a day
  // is weighed against the goal it had.
  targetsHistory?: TargetsPeriod[]
  meals: Array<{ date: Date; calories: number; protein: number; carbs: number; fat: number }>
  weighIns: Array<{ date: Date; weightKg: number }>
  workouts: Array<{
    date: Date
    name: string
    perceivedEffort: number | null
    exercises: Array<{ name: string; completedSets: number }>
  }>
  activity: Array<{
    date: Date
    steps: number | null
    sleepMinutes: number | null
    activeKcal: number | null
    // Mel, 2026-09-30 — the night's deep sleep and blood oxygen (absent from
    // a watch that doesn't publish them).
    deepSleepMinutes?: number | null
    spo2Avg?: number | null
    spo2Min?: number | null
  }>
}

// Deep sleep usually makes 13–23 % of a night; watches estimate it roughly,
// hence the margin.
const DEEP_SHARE_LOW = 0.1
const SPO2_AVG_LOW = 94
const SPO2_MIN_LOW = 88

// Weeks of health the rules look at (weigh-ins: twice as far back).
export const HEALTH_WINDOW_DAYS = 28

// Mel, 2026-10-04 — what the weight coach also reads: the energy estimate's
// days (oldest first, WEIGHT_CONTEXT_DAYS of them for the diet-break rule),
// the dated weight milestones and the evening energy ratings.
export const WEIGHT_CONTEXT_DAYS = 84
export interface WeightContext {
  energy?: ReadonlyArray<{
    date: string
    intakeKcal: number | null
    tdeeKcal: number
    incomplete: boolean
    partial: boolean
    measuredWeightKg: number | null
    restingHeartRate: number | null
    sleepMinutes: number | null
  }>
  goals?: ReadonlyArray<{ weightKg: number; date: string }>
  ratings?: ReadonlyArray<{ date: string; rating: number }>
}

// A day in real deficit; protein to keep the muscle in a deficit (g/kg);
// above this share of the weight lost a week, muscle goes with it.
const DEFICIT_DAY_KCAL = 200
const PROTEIN_IN_DEFICIT_G_PER_KG = 1.6
const FAST_PACE_SHARE = 0.01
const FLAT_KG_PER_WEEK = 0.1

function kgPerWeek(points: ReadonlyArray<{ date: string; weightKg: number }>): number | null {
  if (points.length < 4) return null
  const xs = points.map((p) => Date.parse(`${p.date}T00:00:00Z`) / 86_400_000)
  if (Math.max(...xs) - Math.min(...xs) < 10) return null
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length
  const my = points.reduce((a, p) => a + p.weightKg, 0) / points.length
  const sxx = xs.reduce((sum, x) => sum + (x - mx) ** 2, 0)
  return (xs.reduce((sum, x, i) => sum + (x - mx) * (points[i]!.weightKg - my), 0) / sxx) * 7
}

const median = (values: number[]): number | null => {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]!
}
const mean = (values: number[]): number | null =>
  values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length

const shift = (key: string, days: number) =>
  new Date(Date.parse(`${key}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)

// Mel, 2026-10-04 — protein in a deficit, the pace, a real plateau, a diet
// break, a milestone reached. `trends` so far (the plateau feeds the break).
function weightTrends(data: HealthData, today: string, context: WeightContext, trends: Trend[]): Trend[] {
  const found: Trend[] = []
  const energy = context.energy ?? []
  const complete = energy.filter((d) => d.date < today && d.intakeKcal !== null && !d.incomplete && !d.partial)
  const balance = (d: (typeof complete)[number]) => d.intakeKcal! - d.tdeeKcal
  const weighIns = energy
    .filter((d) => d.measuredWeightKg !== null && d.date <= today)
    .map((d) => ({ date: d.date, weightKg: d.measuredWeightKg! }))
  const between = (from: string, to: string) => weighIns.filter((w) => w.date >= from && w.date <= to)
  const weight = weighIns[weighIns.length - 1]?.weightKg ?? null

  // Protein in a deficit: under 1.6 g/kg over the last logged days.
  const lastFour = complete.filter((d) => d.date >= shift(today, -4))
  const recentBalance = mean(lastFour.map(balance))
  if (weight && recentBalance !== null && recentBalance < -250 && !trends.some((t) => t.kind === 'protein_low')) {
    const days = loggedDays(data, today).slice(0, 4)
    const protein = mean(days.map((d) => d.protein))
    if (days.length >= 3 && protein !== null && protein / weight < PROTEIN_IN_DEFICIT_G_PER_KG) {
      found.push({
        kind: 'protein_in_deficit',
        facts: {
          gPerKg: Math.round((protein / weight) * 10) / 10,
          average: Math.round(protein),
          target: Math.round(PROTEIN_IN_DEFICIT_G_PER_KG * weight),
          days: days.length,
        },
      })
    }
  }

  // The pace over two weeks: losing more than 1 % of the weight a week.
  const pace = kgPerWeek(between(shift(today, -14), today))
  if (weight && pace !== null && pace < 0 && -pace / weight > FAST_PACE_SHARE) {
    found.push({
      kind: 'pace_fast',
      facts: { kgPerWeek: Math.round(pace * 100) / 100, percent: Math.round((-pace / weight) * 1000) / 10 },
    })
  }

  // A real plateau: flat for 3 weeks while the logged days were in deficit.
  const flat = kgPerWeek(between(shift(today, -21), today))
  const plateauDays = complete.filter((d) => d.date >= shift(today, -21))
  const plateauBalance = mean(plateauDays.map(balance))
  const plateau =
    flat !== null && Math.abs(flat) < FLAT_KG_PER_WEEK && plateauDays.length >= 10 && plateauBalance! < -DEFICIT_DAY_KCAL
  if (plateau) {
    found.push({
      kind: 'plateau',
      facts: { weeks: 3, deficit: Math.round(-plateauBalance!), loggedDays: plateauDays.length },
    })
  }

  // A diet break: weeks of deficit in a row, and the body saying so.
  let weeks = 0
  for (let w = 1; w <= 16; w += 1) {
    const week = complete.filter((d) => d.date >= shift(today, -7 * w) && d.date < shift(today, -7 * (w - 1)))
    const weekBalance = mean(week.map(balance))
    if (week.length < 3 || weekBalance === null || weekBalance >= -DEFICIT_DAY_KCAL) break
    weeks += 1
  }
  if (weeks >= 8) {
    const signals: string[] = []
    if (plateau) signals.push('poids bloqué')
    const ratings = [...(context.ratings ?? [])].filter((r) => r.date < today).sort((a, b) => b.date.localeCompare(a.date))
    const lastWeek = mean(ratings.filter((r) => r.date >= shift(today, -7)).map((r) => r.rating))
    const before = mean(ratings.filter((r) => r.date < shift(today, -7) && r.date >= shift(today, -28)).map((r) => r.rating))
    if (lastWeek !== null && before !== null && lastWeek < before - 0.5) signals.push('énergie en baisse')
    const restNow = median(energy.filter((d) => d.date >= shift(today, -7) && d.restingHeartRate !== null).map((d) => d.restingHeartRate!))
    const restThen = median(
      energy
        .filter((d) => d.date < shift(today, -49) && d.date >= shift(today, -56) && d.restingHeartRate !== null)
        .map((d) => d.restingHeartRate!),
    )
    if (restNow !== null && restThen !== null && restNow - restThen >= 4) signals.push('pouls au repos en hausse')
    const sleepNow = mean(energy.filter((d) => d.date >= shift(today, -7) && d.sleepMinutes !== null).map((d) => d.sleepMinutes!))
    const sleepThen = mean(
      energy
        .filter((d) => d.date < shift(today, -21) && d.date >= shift(today, -56) && d.sleepMinutes !== null)
        .map((d) => d.sleepMinutes!),
    )
    if (sleepNow !== null && sleepThen !== null && sleepNow < sleepThen - 30) signals.push('sommeil plus court')
    if (weeks >= 12 || signals.length > 0) {
      found.push({ kind: 'diet_break', facts: { weeks, signals: signals.join(', ') || 'aucun encore' } })
    }
  }

  // A milestone crossed this week: a week at maintenance before the next.
  const goals = [...(context.goals ?? [])].sort((a, b) => a.date.localeCompare(b.date))
  const first = weighIns[0]?.weightKg ?? null
  const thisWeek = between(shift(today, -6), today)
  const earlier = between(shift(today, -28), shift(today, -7))
  if (first !== null && thisWeek.length > 0 && earlier.length > 0) {
    const crossed = (goal: number, kg: number) => (goal < first ? kg <= goal : kg >= goal)
    const reached = goals.filter(
      (goal) => goal.weightKg !== first && thisWeek.some((w) => crossed(goal.weightKg, w.weightKg)) && !earlier.some((w) => crossed(goal.weightKg, w.weightKg)),
    )
    const goal = reached[reached.length - 1]
    if (goal) {
      const next = goals.find((g) => g.date > goal.date && !crossed(g.weightKg, weight ?? first))
      found.push({
        kind: 'milestone_reached',
        facts: { goalKg: goal.weightKg, next: next ? next.weightKg : '—' },
      })
    }
  }
  return found
}

const day = (date: Date): string => date.toISOString().slice(0, 10)

// Epic 20 (FR-45): drifting trends, detected by rules — no AI quota spent.
// Pure: fed with health-context-service's HealthData, "today" in Paris.

export type TrendKind = Exclude<CoachAlertKind, 'note_link' | 'battle'>

export interface Trend {
  kind: TrendKind
  // The numbers behind it, for the coach's phrasing and the template text.
  facts: Record<string, number | string>
}

// Logged days before today (today's log is still in progress), newest first.
function loggedDays(data: HealthData, today: string) {
  const byDay = new Map<string, { calories: number; protein: number }>()
  for (const meal of data.meals) {
    const key = day(meal.date)
    if (key >= today) continue
    const total = byDay.get(key) ?? { calories: 0, protein: 0 }
    total.calories += meal.calories
    total.protein += meal.protein
    byDay.set(key, total)
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, totals]) => ({ date, ...totals }))
}

// `activityKcal`: each day's activity (watch / workouts), from the energy
// estimate — the day's budget is the goal plus it, as on the Nutrition screen
// (Mel, 2026-09-29: warned over 1200 kcal on days his sessions raised it).
export function detectTrends(
  data: HealthData,
  today: string,
  activityKcal: ReadonlyMap<string, number> = new Map(),
  context: WeightContext = {},
): Trend[] {
  const trends: Trend[] = []
  const days = loggedDays(data, today)

  if (data.targets && data.targets.protein > 0) {
    const last = days.slice(0, 4)
    if (last.length >= 3) {
      const average = last.reduce((sum, d) => sum + d.protein, 0) / last.length
      if (average < 0.8 * data.targets.protein) {
        trends.push({
          kind: 'protein_low',
          facts: { average: Math.round(average), target: data.targets.protein, days: last.length },
        })
      }
    }
  }

  if (data.targets && data.targets.calories > 0) {
    const current = data.targets.calories
    const goalOn = (date: string) =>
      (data.targetsHistory ?? []).find((period) => period.until >= date)?.targets.calories ?? current
    const last = days.slice(0, 5).map((d) => ({ ...d, budget: goalOn(d.date) + (activityKcal.get(d.date) ?? 0) }))
    const over = last.filter((d) => d.calories > 1.1 * d.budget)
    if (last.length >= 4 && over.length >= 4) {
      const average = over.reduce((sum, d) => sum + d.calories, 0) / over.length
      const budget = over.reduce((sum, d) => sum + d.budget, 0) / over.length
      trends.push({
        kind: 'calories_high',
        facts: {
          days: over.length,
          of: last.length,
          average: Math.round(average),
          targetWithActivity: Math.round(budget),
        },
      })
    }
  }

  const trainingDays = data.workouts
    .filter((w) => w.exercises.some((e) => e.completedSets > 0))
    .map((w) => day(w.date))
    .filter((d) => d <= today)
    .sort()
  const lastTraining = trainingDays[trainingDays.length - 1]
  if (lastTraining && daysBetween(lastTraining, today) >= 6) {
    trends.push({
      kind: 'no_workout',
      facts: { days: daysBetween(lastTraining, today), last: lastTraining },
    })
  }

  // Mel, 2026-10-04: « weight_flat » gave way to a real plateau (in deficit,
  // weightTrends below) — flat on purpose is not a plateau.
  const nights = data.activity
    .filter((a) => a.sleepMinutes !== null && day(a.date) <= today)
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(0, 5)
  if (nights.length >= 4) {
    const average = nights.reduce((sum, a) => sum + a.sleepMinutes!, 0) / nights.length
    if (average < 390) {
      trends.push({
        kind: 'sleep_short',
        facts: { averageMinutes: Math.round(average), nights: nights.length },
      })
    }
  }

  // The last 7 nights with stages: deep sleep low on average.
  const staged = data.activity
    .filter((a) => a.deepSleepMinutes != null && a.sleepMinutes != null && a.sleepMinutes > 0 && day(a.date) <= today)
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(0, 7)
  if (staged.length >= 4) {
    const deep = staged.reduce((sum, a) => sum + a.deepSleepMinutes!, 0)
    const slept = staged.reduce((sum, a) => sum + a.sleepMinutes!, 0)
    if (deep / slept < DEEP_SHARE_LOW) {
      trends.push({
        kind: 'sleep_deep_low',
        facts: {
          averageMinutes: Math.round(deep / staged.length),
          sharePercent: Math.round((deep / slept) * 100),
          nights: staged.length,
        },
      })
    }
  }

  // The last 7 nights measured: blood oxygen low on 3 or more.
  const measured = data.activity
    .filter((a) => (a.spo2Avg != null || a.spo2Min != null) && day(a.date) <= today)
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(0, 7)
  const lowNights = measured.filter(
    (a) => (a.spo2Avg != null && a.spo2Avg < SPO2_AVG_LOW) || (a.spo2Min != null && a.spo2Min < SPO2_MIN_LOW),
  )
  if (lowNights.length >= 3) {
    const minima = lowNights.map((a) => a.spo2Min).filter((value): value is number => value != null)
    trends.push({
      kind: 'spo2_low',
      facts: {
        nights: lowNights.length,
        of: measured.length,
        lowest: minima.length > 0 ? Math.round(Math.min(...minima)) : '—',
      },
    })
  }

  return [...trends, ...weightTrends(data, today, context, trends)]
}

// Mel, 2026-10-04 — how the coach phrases each kind (the AI's prompt).
export function trendGuidance(kind: TrendKind): string {
  switch (kind) {
    case 'pace_fast':
      return 'Simple conseil, pas une alerte : la perte est rapide (plus de 1 % du poids par semaine), du muscle peut partir avec. Propose de réduire un peu le déficit, en disant clairement que si Mel se sent bien, libre de continuer.'
    case 'diet_break':
      return 'Propose une pause de déficit : une semaine (ou deux) à la maintenance, calories = métabolisme + activité, puis reprise. Explique que ça rend le déficit plus tenable, sans rien perdre. Ton calme, pas de dépassement de soi ici.'
    case 'milestone_reached':
      return "Félicite pour l'étape atteinte, puis propose une semaine à la maintenance avant l'étape suivante pour consolider."
    case 'plateau':
      return 'Plateau malgré un déficit : propose dans l’ordre de vérifier la saisie (extras, boissons, huile), l’activité réelle, puis l’adaptation du corps ; pas de panique, 3 semaines de plateau arrivent souvent.'
    case 'protein_in_deficit':
      return 'En déficit, les protéines protègent le muscle : vise 1,6 g par kg, avec des idées concrètes de sources.'
    default:
      return ''
  }
}

// Used when Gemini can't phrase it — an alert is never lost.
export function templateAlert(trend: Trend): { title: string; body: string } {
  const f = trend.facts
  switch (trend.kind) {
    case 'protein_low':
      return {
        title: 'Protéines en retrait',
        body: `${f.average} g par jour en moyenne sur tes ${f.days} derniers jours, pour un objectif de ${f.target} g. Ajoute une source de protéines à chaque repas : œufs, skyr, poulet, légumineuses.`,
      }
    case 'calories_high':
      return {
        title: 'Calories au-dessus de l’objectif',
        body: `${f.days} jours sur ${f.of} au-dessus de ton objectif du jour, activité comprise (${f.average} kcal mangées pour ${f.targetWithActivity} kcal d’objectif en moyenne ces jours-là). Repère le repas qui déborde et allège-le demain.`,
      }
    case 'no_workout':
      return {
        title: `${f.days} jours sans séance`,
        body: 'Ta dernière séance date un peu : une séance courte aujourd’hui suffit à relancer la machine.',
      }
    case 'weight_flat':
      return {
        title: 'Poids stable depuis 3 semaines',
        body: `De ${f.from} à ${f.to} kg. Vérifie tes portions sur une semaine complète et garde tes séances : le plateau ne dure pas.`,
      }
    case 'sleep_short':
      return {
        title: 'Sommeil court',
        body: `${Math.floor(Number(f.averageMinutes) / 60)} h ${String(Number(f.averageMinutes) % 60).padStart(2, '0')} par nuit en moyenne sur ${f.nights} nuits. Vise 7 h : la récupération fait aussi les progrès.`,
      }
    case 'sleep_deep_low':
      return {
        title: 'Peu de sommeil profond',
        body: `${f.averageMinutes} min de sommeil profond par nuit en moyenne (${f.sharePercent} % de tes nuits) sur ${f.nights} nuits, d’après ta montre. Des horaires réguliers, pas d’écran ni d’alcool tard et une chambre fraîche l’aident.`,
      }
    case 'protein_in_deficit':
      return {
        title: 'Protéines trop basses en déficit',
        body: `${f.average} g par jour (${String(f.gPerKg).replace('.', ',')} g/kg) sur tes ${f.days} derniers jours, en plein déficit. Vise ${f.target} g (1,6 g/kg) pour garder ton muscle : œufs, skyr, poulet, poisson, légumineuses.`,
      }
    case 'pace_fast':
      return {
        title: 'Tu perds vite',
        body: `${String(f.kgPerWeek).replace('.', ',').replace('-', '−')} kg par semaine sur 2 semaines (${String(f.percent).replace('.', ',')} % de ton poids). Au-delà de 1 %, du muscle part avec : réduire un peu le déficit aide. Si tu te sens bien, libre à toi de continuer.`,
      }
    case 'plateau':
      return {
        title: 'Plateau depuis 3 semaines',
        body: `Ton poids ne bouge plus alors que tes jours saisis sont en déficit (~${f.deficit} kcal par jour). Vérifie d’abord la saisie (extras, boissons, huile), puis ton activité réelle ; un plateau de quelques semaines est fréquent.`,
      }
    case 'diet_break':
      return {
        title: `${f.weeks} semaines de déficit`,
        body: `Signaux : ${f.signals}. Une semaine à la maintenance (métabolisme + activité) rend la suite plus tenable sans rien perdre. Tu reprends le déficit ensuite.`,
      }
    case 'milestone_reached':
      return {
        title: `Étape atteinte : ${String(f.goalKg).replace('.', ',')} kg`,
        body: `Bravo ! Une semaine à la maintenance consolide ce poids avant ${f.next === '—' ? 'la suite' : `l’étape suivante (${String(f.next).replace('.', ',')} kg)`}.`,
      }
    case 'spo2_low':
      return {
        title: 'Oxygène bas la nuit',
        body: `Ta montre a mesuré un taux d’oxygène bas ${f.nights} nuits sur ${f.of} (jusqu’à ${f.lowest} %). Une montre se trompe souvent la nuit ; si ça se répète, ou si tu ronfles ou si tes réveils sont difficiles, parles-en à un médecin.`,
      }
  }
}
