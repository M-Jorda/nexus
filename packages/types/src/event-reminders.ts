import { addDays, isoWeekday, type CalendarKind, type Occurrence } from './calendar'

// Story 32.3 — the three steps of event reminders, as pure rules shared by the
// phone (which schedules local notifications) and the tests. No clock, no I/O.
//
//   1. Sunday report : the coming week's events, one notification.
//   2. The day before: one reminder per event, at a time chosen (18:00).
//   3. The same day  : an event without a time rings at a time chosen (09:00);
//                      one with a time keeps its 30 minutes before.
//
// De-duplication rule (the single one, applied to every reminder of one
// event): two reminders of the same occurrence closer than MERGE_WINDOW_MIN
// minutes are the same moment — only the most specific is kept, in this
// order: soon (30 min before) > eve (day before) > day (morning) > remind
// ("N days before" extra). A day-before (eve) reminder that falls within the window
// of a Sunday report showing that occurrence is dropped too (the report
// already said it; `soon`, `day` and `remind` are kept).

export const MERGE_WINDOW_MIN = 60

export const DEFAULT_EVENT_REMINDER_TIMES = { weekly: '18:00', eve: '18:00', day: '09:00' } as const

export type EventReminderStep = 'soon' | 'eve' | 'day' | 'remind'

const STEP_RANK: Record<EventReminderStep, number> = { soon: 0, eve: 1, day: 2, remind: 3 }

// "HH:MM" (24 h) or the fallback; "9:5" is not accepted, "9:05" is padded.
// Also read: "18h30", "18h", "1830", "930".
export function normalizeReminderTime(raw: string | null | undefined, fallback: string): string {
  const text = (raw ?? '').trim()
  const match = /^(\d{1,2}):(\d{2})$/.exec(text) ?? /^(\d{1,2})[hH](\d{2})?$/.exec(text) ?? /^(\d{1,2})(\d{2})$/.exec(text)
  if (!match) return fallback
  const hours = Number(match[1])
  const minutes = Number(match[2] ?? 0)
  if (hours > 23 || minutes > 59) return fallback
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

export function reminderTimeParts(time: string): [number, number] {
  const [h, m] = time.split(':').map(Number) as [number, number]
  return [h, m]
}

// The date key of the next Sunday whose report time is still ahead, `skip`
// Sundays further on (0 = the next one). `nowMinutes` = minutes since local midnight.
export function sundayReportDay(today: string, nowMinutes: number, time: string, skip = 0): string {
  const [h, m] = reminderTimeParts(time)
  let ahead = 7 - isoWeekday(today)
  if (ahead === 0 && nowMinutes >= h * 60 + m) ahead = 7
  return addDays(today, ahead + 7 * skip)
}

export interface WeekReportLine {
  key: string
  // First day of the occurrence inside the week (a multi-day one that began
  // earlier is shown on Monday).
  day: string
  time: string | null
  title: string
}

// The occurrences of the week following the report's Sunday (Monday to the
// next Sunday), of the kinds asked. Absences and tasks are not events here.
export function weekReportLines(
  occurrences: Occurrence[],
  sunday: string,
  kinds: ReadonlyArray<CalendarKind>,
): WeekReportLine[] {
  const monday = addDays(sunday, 1)
  const last = addDays(sunday, 7)
  return occurrences
    .filter((o) => kinds.includes(o.rule.kind) && o.end >= monday && o.start <= last)
    .map((o) => ({
      key: o.key,
      day: o.start < monday ? monday : o.start,
      // A multi-day one that began before Monday has no time on its Monday line.
      time: o.rule.allDay || o.start < monday ? null : o.rule.startTime,
      title: o.rule.title,
    }))
    .sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? '').localeCompare(b.time ?? '') || a.title.localeCompare(b.title))
}

// The notification's body: one line per event ("Lun 09:30 · Title"), capped,
// then "+ N more". `dayLabel` and `more` carry the language.
export const WEEK_REPORT_MAX_LINES = 6

// The occurrence keys the body actually shows (the others hide in "+ N more"
// and are not "told").
export function weekReportShownKeys(lines: WeekReportLine[], maxLines = WEEK_REPORT_MAX_LINES): string[] {
  return lines.slice(0, maxLines).map((line) => line.key)
}

export function weekReportBody(
  lines: WeekReportLine[],
  format: { dayLabel: (day: string) => string; more: (count: number) => string },
  maxLines = WEEK_REPORT_MAX_LINES,
): string {
  const shown = lines.slice(0, maxLines).map((line) => {
    const when = line.time ? `${format.dayLabel(line.day)} ${line.time}` : format.dayLabel(line.day)
    return `${when} · ${line.title}`
  })
  if (lines.length > maxLines) shown.push(format.more(lines.length - maxLines))
  return shown.join('\n')
}

export interface EventReminderItem {
  key: string
  // The occurrence the reminder is about (`Occurrence.key`).
  group: string
  step: EventReminderStep
  // Epoch milliseconds.
  at: number
}

export interface WeekReportItem {
  at: number
  // The occurrences the report lists.
  covers: string[]
}

// The keys of the per-event reminders to drop so that none rings twice for the
// same event at the same moment (see the rule above).
export function duplicateReminderKeys(items: EventReminderItem[], reports: WeekReportItem[] = []): Set<string> {
  const window = MERGE_WINDOW_MIN * 60_000
  const dropped = new Set<string>()
  const ordered = [...items].sort((a, b) => STEP_RANK[a.step] - STEP_RANK[b.step] || a.at - b.at)
  const kept: EventReminderItem[] = []
  for (const item of ordered) {
    const sameMoment = kept.some((other) => other.group === item.group && Math.abs(other.at - item.at) < window)
    const told = reports.some((r) => r.covers.includes(item.group) && Math.abs(r.at - item.at) < window)
    if (sameMoment || (told && item.step === 'eve')) dropped.add(item.key)
    else kept.push(item)
  }
  return dropped
}
