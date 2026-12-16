import type { PrismaClient } from '@prisma/client'
import {
  JOURNAL_INTRO,
  JOURNAL_PROMPTS_SCHEMA,
  JOURNAL_SYSTEM,
  JOURNAL_WEEK_SCHEMA,
  journalQuestionsPrompt,
  journalThemeFor,
  parseJournalQuestions,
  parseWeekSummary,
  personalize,
  promptName,
  renderDayContext,
  weekDays,
  weekSummaryPrompt,
  type JournalAnswer,
  type WeekSummary,
} from '@nexus/types'
import { userFirstName } from '../lib/user-name.js'
import { generateJson } from './ai/llm-chat-service.js'

// Mel, 2026-10-06 — the journal's AI: tonight's questions from the theme and
// the day, the Sunday summary, and what it knows of Mel (readable and
// correctable by Mel). Mel, 2026-10-12: Claude first, Gemini when Claude
// can't — and the phone asks Gemini itself when the PC is away (the prompts
// are shared: @nexus/types journal-ai.ts).

const dayKey = (date: Date) => date.toISOString().slice(0, 10)
const dayDate = (key: string) => new Date(`${key}T00:00:00.000Z`)
const addDays = (key: string, days: number) => dayKey(new Date(dayDate(key).getTime() + days * 86_400_000))

const ROUTE = { claude: 'sonnet' as const, claudeTimeoutMs: 180_000 }

const SYSTEM = JOURNAL_SYSTEM

// ── A day, as Claude reads it ──

export async function dayContext(prisma: PrismaClient, userId: string, date: string): Promise<string> {
  const day = dayDate(date)
  const next = dayDate(addDays(date, 1))
  const [events, due, doneExtra, workouts, energy, examen, entry] = await Promise.all([
    prisma.event.findMany({ where: { userId, date: day }, select: { title: true, startTime: true } }),
    prisma.task.findMany({
      where: { userId, dueDate: day },
      select: { title: true, doneAt: true, dueTime: true, origin: true },
      orderBy: { dueTime: 'asc' },
    }),
    prisma.task.findMany({
      where: { userId, doneAt: { gte: day, lt: next }, NOT: { dueDate: day } },
      select: { title: true },
    }),
    prisma.workoutLog.findMany({ where: { userId, date: day, endedAt: { not: null } }, select: { name: true } }),
    prisma.energyRating.findFirst({ where: { userId, date: day }, select: { rating: true, forecast: true } }),
    prisma.examenLog.findFirst({ where: { userId, date: day }, select: { noteId: true } }),
    prisma.journalEntry.findFirst({ where: { userId, date: day } }),
  ])
  const note = examen
    ? await prisma.note.findFirst({ where: { id: examen.noteId, userId }, select: { content: true } })
    : null
  return renderDayContext({
    events,
    due,
    doneExtra: doneExtra.map((t) => t.title),
    workouts: workouts.map((w) => w.name),
    energy,
    mood: entry?.mood ?? null,
    examen: note?.content ?? null,
    answers: (entry?.answers as JournalAnswer[] | null) ?? [],
    content: entry?.content ?? '',
  })
}

async function pagesBefore(prisma: PrismaClient, userId: string, date: string): Promise<number> {
  return prisma.journalEntry.count({ where: { userId, date: { lt: dayDate(date) } } })
}

async function profileText(prisma: PrismaClient, userId: string): Promise<string | null> {
  return (await prisma.journalProfile.findUnique({ where: { userId } }))?.content ?? null
}

// ── Tonight's questions ──

export async function journalPrompts(
  prisma: PrismaClient,
  userId: string,
  date: string,
): Promise<{ theme: string; intro: boolean; questions: string[] }> {
  const before = await pagesBefore(prisma, userId, date)
  const theme = journalThemeFor(date, before)
  const intro = before < JOURNAL_INTRO.length
  const [context, profile, name] = await Promise.all([
    dayContext(prisma, userId, date),
    profileText(prisma, userId),
    userFirstName(prisma, userId),
  ])
  const value = await generateJson(
    journalQuestionsPrompt({ date, theme, intro, before, who: promptName(name), profile, context }),
    personalize(SYSTEM, name),
    JOURNAL_PROMPTS_SCHEMA,
    { ...ROUTE, temperature: 0.7 },
  )
  return { theme: theme.title, intro, questions: parseJournalQuestions(value, theme.questions) }
}

// ── The Sunday summary ──

export type { WeekSummary }

export async function summarizeWeek(
  prisma: PrismaClient,
  userId: string,
  weekStart: string,
): Promise<WeekSummary> {
  const days = weekDays(weekStart)
  const contexts = await Promise.all(days.map((day) => dayContext(prisma, userId, day)))
  const name = await userFirstName(prisma, userId)
  const value = await generateJson(
    weekSummaryPrompt({ days, contexts, who: promptName(name), profile: await profileText(prisma, userId) }),
    personalize(SYSTEM, name),
    JOURNAL_WEEK_SCHEMA,
    { ...ROUTE, temperature: 0.5 },
  )
  const summary = parseWeekSummary(value)
  await prisma.journalWeek.upsert({
    where: { userId_weekStart: { userId, weekStart: dayDate(weekStart) } },
    create: { userId, weekStart: dayDate(weekStart), summary: summary as never },
    update: { summary: summary as never },
  })
  return summary
}

// ── What Claude knows of Mel ──

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '')

const PROFILE_SCHEMA = { type: 'OBJECT', properties: { content: { type: 'STRING' } }, required: ['content'] }

export async function refreshProfile(prisma: PrismaClient, userId: string): Promise<string> {
  const [current, pages, name] = await Promise.all([
    profileText(prisma, userId),
    prisma.journalEntry.findMany({ where: { userId }, orderBy: { date: 'asc' } }),
    userFirstName(prisma, userId),
  ])
  const who = promptName(name)
  const introPages = pages.slice(0, JOURNAL_INTRO.length)
  const recent = pages.slice(JOURNAL_INTRO.length).slice(-30)
  const render = (page: (typeof pages)[number]) => {
    const answers = ((page.answers as JournalAnswer[] | null) ?? [])
      .filter((item) => item.answer.trim())
      .map((item) => `  ${item.question} ${item.answer.trim()}`)
    return [`— ${dayKey(page.date)}${page.mood ? ` (humeur ${page.mood}/5)` : ''}`, ...answers, page.content.trim() ? `  ${page.content.trim()}` : '']
      .filter(Boolean)
      .join('\n')
  }
  const value = (await generateJson(
    `Fiche actuelle « Ce que je sais de toi » (${who} a pu la corriger : ses corrections font foi) :
${current ?? 'vide'}

Pages de présentation :
${introPages.map(render).join('\n\n') || 'aucune'}

Pages récentes :
${recent.map(render).join('\n\n') || 'aucune'}

Réécris la fiche, adressée à ${who} (« tu »), en sections courtes avec un titre chacune : Qui tu es · Ce qui compte pour toi · Ce qui te ressource · Ce qui te pèse · Tes projets et envies · Comment te parler · Ce que je remarque (des tendances prudentes, datées si utile). Garde ce qui reste vrai, ajoute ce qui est nouveau, retire ce que ${who} a contredit. Rien d'inventé, aucun diagnostic. 400 mots au plus.`,
    personalize(SYSTEM, name),
    PROFILE_SCHEMA,
    { ...ROUTE, temperature: 0.4 },
  )) as { content?: unknown } | null
  const content = text(value?.content, 8000)
  if (!content) return current ?? ''
  await prisma.journalProfile.upsert({
    where: { userId },
    create: { userId, content },
    update: { content },
  })
  return content
}
