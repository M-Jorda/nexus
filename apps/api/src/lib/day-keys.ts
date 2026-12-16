import type { PrismaClient } from '@prisma/client'

// Calendar days as "YYYY-MM-DD" keys (UTC midnight when a Date is needed,
// matching Prisma's @db.Date columns), plus Paris "today" and the single
// user — shared by the practice, battle, vent, void, coach and digest
// services instead of each keeping its own copy.

export const DAY_MS = 86_400_000

export const dayKey = (date: Date): string => date.toISOString().slice(0, 10)

export const dayDate = (key: string): Date => new Date(`${key}T00:00:00Z`)

export const addDays = (key: string, days: number): string =>
  dayKey(new Date(dayDate(key).getTime() + days * DAY_MS))

export const daysBetween = (from: string, to: string): number =>
  Math.round((dayDate(to).getTime() - dayDate(from).getTime()) / DAY_MS)

export function mondayOf(key: string): string {
  return addDays(key, -((dayDate(key).getUTCDay() + 6) % 7))
}

const PARIS_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' })

// The Paris calendar day of an instant.
export function parisDate(date: Date): string {
  return PARIS_DAY.format(date)
}

// Mel, 2026-10-10 — « rentré après minuit… ma journée n'était pas finie »: the
// day lived ends at 05:00, not midnight — the evening examen, its plan, the
// Terre, and "demain" in a note dictated in the small hours.
export const LIVED_DAY_ENDS_HOUR = 5

export function livedParisDate(date: Date): string {
  return parisDate(new Date(date.getTime() - LIVED_DAY_ENDS_HOUR * 3_600_000))
}

const PARIS_TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Paris',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

// The Paris wall-clock time of an instant, "HH:MM".
export function parisTime(date: Date): string {
  return PARIS_TIME.format(date)
}

// Single-user system (A-4): scheduled jobs act for the one account.
export async function firstUserId(prisma: PrismaClient): Promise<string | null> {
  const user = await prisma.user.findFirst({ select: { id: true }, orderBy: { createdAt: 'asc' } })
  return user?.id ?? null
}
