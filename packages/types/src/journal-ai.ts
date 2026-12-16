import type { JournalAnswer } from './entities'
import { MOOD_EMOJIS, type JournalTheme } from './journal'

// Mel, 2026-10-12 — « hors-ligne du serveur, Gemini peut tout faire »: the
// journal's AI — its instructions, the prompts of tonight's questions and of
// the Sunday summary, the checks on their answers and a day as the AI reads
// it — shared by the PC (apps/api journal-service.ts, Claude) and the phone
// (apps/mobile src/ai/journal-here.ts, Gemini when the PC is away). Only the
// reading of the data differs.

export const JOURNAL_SYSTEM = `Tu accompagnes le journal intime de Mel, dans son application NEXUS. Tu écris en français, en tutoyant, avec chaleur et justesse, sans flatterie ni jargon.
Tu n'es pas psychologue : tu relèves des tendances dans ce que Mel écrit, sans diagnostic ni étiquette. Si quelque chose de lourd revient (détresse, idées noires, épuisement), tu le dis avec douceur et tu suggères d'en parler à un proche ou à un professionnel.
Le genre de Mel n'est pas précisé : aucun accord masculin ou féminin qui se rapporte à Mel (pas « fatigué(e) », « fier/fière » : tourne la phrase autrement).`

// ── A day, as the AI reads it ──

export interface JournalDayData {
  events: Array<{ title: string; startTime: string | null }>
  // Due that day; origin 'plan'/'missed' = planned at the previous examen.
  due: Array<{ title: string; doneAt: unknown; dueTime: string | null; origin: string }>
  // Done that day though due another.
  doneExtra: string[]
  workouts: string[]
  energy: { rating: number; forecast: number | null } | null
  mood: number | null
  examen: string | null
  answers: JournalAnswer[]
  content: string
}

export function renderDayContext(day: JournalDayData): string {
  const lines: string[] = []
  if (day.events.length) {
    lines.push(`Agenda : ${day.events.map((e) => `${e.startTime ? `${e.startTime} ` : ''}${e.title}`).join(' ; ')}.`)
  }
  // Mel, 2026-10-12 — the day planned at the previous examen (its mini
  // timetable, with the hours said) apart from the other tasks: the AI
  // compares what was planned with what was done.
  const due = [...day.due].sort((a, b) => (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99'))
  const item = (t: (typeof due)[number]) =>
    `${t.dueTime ? `${t.dueTime} ` : ''}${t.title}${t.doneAt ? ' (fait)' : ' (pas fait)'}`
  const planned = due.filter((t) => t.origin === 'plan' || t.origin === 'missed')
  const others = due.filter((t) => t.origin !== 'plan' && t.origin !== 'missed')
  if (planned.length) lines.push(`Prévu la veille au soir : ${planned.map(item).join(' ; ')}.`)
  if (others.length) lines.push(`Prévu : ${others.map(item).join(' ; ')}.`)
  if (day.doneExtra.length) lines.push(`Fait en plus : ${day.doneExtra.join(' ; ')}.`)
  if (day.workouts.length) lines.push(`Séance de sport : ${day.workouts.join(', ')}.`)
  if (day.energy) {
    lines.push(
      `Énergie : ${day.energy.rating}/5${day.energy.forecast ? ` (prévue le matin ${day.energy.forecast}/5)` : ''}.`,
    )
  }
  if (day.mood) lines.push(`Humeur : ${MOOD_EMOJIS[day.mood - 1] ?? ''} ${day.mood}/5.`)
  if (day.examen?.trim()) lines.push(`Examen du soir : ${day.examen.trim().slice(0, 2000)}`)
  for (const answer of day.answers) {
    if (answer.answer.trim()) lines.push(`Journal — ${answer.question} ${answer.answer.trim()}`)
  }
  if (day.content.trim()) lines.push(`Journal, texte libre : ${day.content.trim()}`)
  return lines.join('\n')
}

// ── Tonight's questions ──

export const JOURNAL_PROMPTS_SCHEMA = {
  type: 'OBJECT',
  properties: { questions: { type: 'ARRAY', items: { type: 'STRING' } } },
  required: ['questions'],
}

export function journalQuestionsPrompt(input: {
  date: string
  theme: JournalTheme
  intro: boolean
  before: number
  who: string
  profile: string | null
  context: string
}): string {
  const { date, theme, intro, before, who, profile, context } = input
  return `Thème de la page du ${date} : « ${theme.title} »${intro ? ` (semaine de présentation, jour ${before + 1} sur 7 : ${who} se présente, tu apprends à le connaître — sans accord de genre)` : ''}.
Exemples de questions pour ce thème : ${theme.questions.join(' / ')}

Ce que tu sais déjà de ${who} :
${profile ?? 'rien encore'}

La journée de ${who} :
${context || 'rien de noté'}

Écris 3 questions pour la page de ce soir. ${intro ? 'Elles servent la présentation : ouvertes, personnelles, une à la fois.' : "Deux portent sur le thème, l'une au moins rattachée à un fait précis de la journée (un événement, une tâche faite ou pas, la séance, l'énergie) ; la troisième part d'un fait de la journée, quel que soit le thème."} Courtes (25 mots au plus), ouvertes, jamais une redite des exemples mot pour mot. N'invente aucun fait.`
}

export function parseJournalQuestions(value: unknown, fallback: string[]): string[] {
  const raw = (value as { questions?: unknown } | null)?.questions
  const questions = (Array.isArray(raw) ? raw : [])
    .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
    .map((q) => q.trim().slice(0, 300))
    .slice(0, 3)
  return questions.length ? questions : fallback
}

// ── The Sunday summary ──

export interface WeekSummary {
  mood: string
  themes: string[]
  highlights: string[]
  plans: string
  remark: string
  next: string
}

export const JOURNAL_WEEK_SCHEMA = {
  type: 'OBJECT',
  properties: {
    mood: { type: 'STRING' },
    themes: { type: 'ARRAY', items: { type: 'STRING' } },
    highlights: { type: 'ARRAY', items: { type: 'STRING' } },
    plans: { type: 'STRING' },
    remark: { type: 'STRING' },
    next: { type: 'STRING' },
  },
  required: ['mood', 'themes', 'highlights', 'plans', 'remark', 'next'],
}

export function weekSummaryPrompt(input: {
  days: string[]
  contexts: string[]
  who: string
  profile: string | null
}): string {
  const { days, contexts, who, profile } = input
  const week = days.map((day, i) => `— ${day}\n${contexts[i] || 'rien de noté'}`).join('\n\n')
  return `La semaine de ${who}, du ${days[0]} au ${days[6]}, jour par jour :
${week}

Ce que tu sais déjà de ${who} :
${profile ?? 'rien encore'}

Fais le résumé du dimanche :
- "mood" : l'humeur et l'énergie sur la semaine en 1 ou 2 phrases, et ce qui semble les avoir fait monter ou baisser (seulement si les données le montrent) ;
- "themes" : les sujets qui reviennent (3 au plus, avec le nombre de jours, ex. « Le travail, 4 soirs sur 7 ») ;
- "highlights" : les moments forts, repris des sourires, remerciements et réussites (4 au plus) ;
- "plans" : le prévu et le fait de la semaine en une phrase (ce qui était prévu, fait, fait en plus) ;
- "remark" : une remarque que ${who} ne voit peut-être pas (une tendance, un lien), prudente ;
- "next" : une piste concrète pour la semaine qui vient.
N'invente rien : un jour sans données ne compte pas.`
}

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
const list = (value: unknown, max: number) =>
  (Array.isArray(value) ? value : [])
    .map((item) => text(item, 300))
    .filter(Boolean)
    .slice(0, max)

export function parseWeekSummary(value: unknown): WeekSummary {
  const obj = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  return {
    mood: text(obj.mood, 600),
    themes: list(obj.themes, 3),
    highlights: list(obj.highlights, 4),
    plans: text(obj.plans, 600),
    remark: text(obj.remark, 600),
    next: text(obj.next, 600),
  }
}

// The 7 days of a week from its Monday ("YYYY-MM-DD").
export function weekDays(weekStart: string): string[] {
  const start = new Date(`${weekStart}T00:00:00.000Z`).getTime()
  return Array.from({ length: 7 }, (_, i) => new Date(start + i * 86_400_000).toISOString().slice(0, 10))
}
