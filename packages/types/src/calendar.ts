// Mel, 2026-09-27 — the calendar's rules, shared by the API (auto-validation,
// reminders) and the phone (display, offline). Pure: no clock, no I/O. Dates
// are "YYYY-MM-DD" keys, computed in UTC so a key never shifts with the
// device's time zone.

export type CalendarKind = 'event' | 'task' | 'workout' | 'birthday' | 'deadline' | 'absence'
export type EventRecurrence = 'weekly' | 'monthly' | 'yearly'
// 0 normal, 1 important, 2 critique — above everything else in a day.
export type EventPriority = 0 | 1 | 2
// Checked by the data the app already syncs, like the Terre socles.
export type EventAutoRule = 'workout' | 'steps' | 'weighIn' | 'meals' | 'examen'

// What the expansion needs of an event (a stored rule or a virtual one).
export interface CalendarRule {
  id: string
  title: string
  kind: CalendarKind
  date: string
  // Inclusive last day of a multi-day event; null for a single day.
  endDate: string | null
  startTime: string | null
  endTime: string | null
  allDay: boolean
  recurrence: EventRecurrence | null
  // Weekly: ISO weekdays (1 = Monday … 7 = Sunday); empty = the start's.
  recurrenceDays: number[]
  recurrenceUntil: string | null
  priority: number
  color: string | null
}

export interface Occurrence<T extends CalendarRule = CalendarRule> {
  rule: T
  // This occurrence's first and last day.
  start: string
  end: string
  spanDays: number
  // `${rule.id}:${start}` — what a completion is keyed on.
  key: string
}

const DAY_MS = 86_400_000

function toTime(key: string): number {
  return Date.parse(`${key}T00:00:00Z`)
}

function toKey(time: number): string {
  return new Date(time).toISOString().slice(0, 10)
}

export function addDays(key: string, days: number): string {
  return toKey(toTime(key) + days * DAY_MS)
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toTime(to) - toTime(from)) / DAY_MS)
}

// ISO weekday: 1 = Monday … 7 = Sunday.
export function isoWeekday(key: string): number {
  const day = new Date(toTime(key)).getUTCDay()
  return day === 0 ? 7 : day
}

// Day `day` of a month, clamped to its last day (31 → 30, 29 feb → 28).
function clampedDay(year: number, month: number, day: number): string {
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return toKey(Date.UTC(year, month, Math.min(day, last)))
}

// Every start of `rule` whose occurrence overlaps [from, to].
function starts(rule: CalendarRule, span: number, from: string, to: string): string[] {
  // An occurrence starting up to span−1 days before `from` still overlaps it.
  const earliest = addDays(from, -(span - 1))
  const last = rule.recurrenceUntil !== null && rule.recurrenceUntil < to ? rule.recurrenceUntil : to
  if (rule.recurrence === null) {
    return rule.date <= to && addDays(rule.date, span - 1) >= from ? [rule.date] : []
  }
  const result: string[] = []
  const first = rule.date > earliest ? rule.date : earliest
  if (rule.recurrence === 'weekly') {
    const days = rule.recurrenceDays.length > 0 ? rule.recurrenceDays : [isoWeekday(rule.date)]
    for (let key = first; key <= last; key = addDays(key, 1)) {
      if (days.includes(isoWeekday(key))) result.push(key)
    }
    return result
  }
  const [year, month, day] = rule.date.split('-').map(Number) as [number, number, number]
  const [firstYear, firstMonth] = first.split('-').map(Number) as [number, number]
  if (rule.recurrence === 'monthly') {
    for (let y = firstYear, m = firstMonth - 1; ; m += 1) {
      if (m > 11) {
        y += 1
        m = 0
      }
      const key = clampedDay(y, m, day)
      if (key > last) break
      if (key >= first) result.push(key)
    }
    return result
  }
  for (let y = firstYear; ; y += 1) {
    const key = clampedDay(y, month - 1, day)
    if (key > last) break
    if (key >= first && y >= year) result.push(key)
  }
  return result
}

export function expandOccurrences<T extends CalendarRule>(rules: T[], from: string, to: string): Array<Occurrence<T>> {
  const occurrences: Array<Occurrence<T>> = []
  for (const rule of rules) {
    const span = rule.endDate !== null && rule.endDate > rule.date ? daysBetween(rule.date, rule.endDate) + 1 : 1
    for (const start of starts(rule, span, from, to)) {
      occurrences.push({ rule, start, end: addDays(start, span - 1), spanDays: span, key: `${rule.id}:${start}` })
    }
  }
  return occurrences.sort(compareOccurrences)
}

// A day's order (Mel): importance first — above even multi-day events — then
// the longest, then all-day before timed, then the time, then the title.
export function compareOccurrences(a: Occurrence, b: Occurrence): number {
  return (
    b.rule.priority - a.rule.priority ||
    b.spanDays - a.spanDays ||
    Number(b.rule.allDay || !b.rule.startTime) - Number(a.rule.allDay || !a.rule.startTime) ||
    (a.rule.startTime ?? '').localeCompare(b.rule.startTime ?? '') ||
    a.start.localeCompare(b.start) ||
    a.rule.title.localeCompare(b.rule.title)
  )
}

export function occursOn(occurrence: Occurrence, day: string): boolean {
  return occurrence.start <= day && occurrence.end >= day
}

// --- Public holidays -------------------------------------------------------

// 'ES-AN': Andalucía's own, on top of Spain's (the app's default region).
export type HolidayCountry = 'FR' | 'ES' | 'ES-AN'

export interface Holiday {
  date: string
  country: HolidayCountry
  // In the country's own language (Mel, 2026-09-27: tells them apart).
  name: string
}

// Easter Sunday (anonymous Gregorian algorithm).
export function easterSunday(year: number): string {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return toKey(Date.UTC(year, month - 1, day))
}

// National holidays, and Andalucía's regional ones. Not the yearly transfers
// of a holiday falling on a Sunday: the Junta decides those by decree.
export function holidaysOf(year: number, country: HolidayCountry): Holiday[] {
  const easter = easterSunday(year)
  const fixed = (monthDay: string, name: string): Holiday => ({ date: `${year}-${monthDay}`, country, name })
  const moving = (offset: number, name: string): Holiday => ({ date: addDays(easter, offset), country, name })
  if (country === 'ES-AN') {
    return [moving(-3, 'Jueves Santo'), fixed('02-28', 'Día de Andalucía')].sort((x, y) => x.date.localeCompare(y.date))
  }
  const list =
    country === 'FR'
      ? [
          fixed('01-01', 'Jour de l’an'),
          moving(1, 'Lundi de Pâques'),
          fixed('05-01', 'Fête du Travail'),
          fixed('05-08', 'Victoire 1945'),
          moving(39, 'Ascension'),
          moving(50, 'Lundi de Pentecôte'),
          fixed('07-14', 'Fête nationale'),
          fixed('08-15', 'Assomption'),
          fixed('11-01', 'Toussaint'),
          fixed('11-11', 'Armistice 1918'),
          fixed('12-25', 'Noël'),
        ]
      : [
          fixed('01-01', 'Año Nuevo'),
          fixed('01-06', 'Epifanía del Señor'),
          moving(-2, 'Viernes Santo'),
          fixed('05-01', 'Fiesta del Trabajo'),
          fixed('08-15', 'Asunción de la Virgen'),
          fixed('10-12', 'Fiesta Nacional de España'),
          fixed('11-01', 'Todos los Santos'),
          fixed('12-06', 'Día de la Constitución'),
          fixed('12-08', 'Inmaculada Concepción'),
          fixed('12-25', 'Natividad del Señor'),
        ]
  return list.sort((x, y) => x.date.localeCompare(y.date))
}

export function holidaysBetween(
  from: string,
  to: string,
  countries: HolidayCountry[] = ['FR', 'ES', 'ES-AN'],
): Holiday[] {
  const result: Holiday[] = []
  for (let year = Number(from.slice(0, 4)); year <= Number(to.slice(0, 4)); year += 1) {
    for (const country of countries) {
      result.push(...holidaysOf(year, country).filter((holiday) => holiday.date >= from && holiday.date <= to))
    }
  }
  return result.sort((x, y) => x.date.localeCompare(y.date) || x.country.localeCompare(y.country))
}

// --- Default domains -------------------------------------------------------

// Mel, 2026-09-27: the starting domains, editable, more can be added.
export const DEFAULT_EVENT_CATEGORIES: Array<{ name: string; color: string }> = [
  { name: 'Sport', color: '#FF6B1A' },
  { name: '42 / Travail', color: '#3B82F6' },
  { name: 'Santé', color: '#22C55E' },
  { name: 'Perso', color: '#8B5CF6' },
  { name: 'Anniversaires', color: '#EC4899' },
]
