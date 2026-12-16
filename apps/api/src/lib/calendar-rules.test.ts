import { describe, expect, it } from 'vitest'
import {
  type CalendarRule,
  compareOccurrences,
  easterSunday,
  expandOccurrences,
  holidaysBetween,
  holidaysOf,
  isoWeekday,
} from '@nexus/types'

// The shared calendar rules (packages/types/src/calendar.ts), tested here —
// the types package has no test runner of its own.

function rule(overrides: Partial<CalendarRule>): CalendarRule {
  return {
    id: 'r',
    title: 'Test',
    kind: 'event',
    date: '2026-09-01',
    endDate: null,
    startTime: null,
    endTime: null,
    allDay: true,
    recurrence: null,
    recurrenceDays: [],
    recurrenceUntil: null,
    priority: 0,
    color: null,
    ...overrides,
  }
}

const starts = (rules: CalendarRule[], from: string, to: string) =>
  expandOccurrences(rules, from, to).map((occurrence) => occurrence.start)

describe('expandOccurrences', () => {
  it('knows the weekdays (2026-09-06 is a Sunday)', () => {
    expect(isoWeekday('2026-09-06')).toBe(7)
    expect(isoWeekday('2026-09-07')).toBe(1)
  })

  it('repeats weekly on the chosen days, until the end date', () => {
    const sport = rule({ date: '2026-09-01', recurrence: 'weekly', recurrenceDays: [1, 4], recurrenceUntil: '2026-09-17' })
    expect(starts([sport], '2026-09-01', '2026-09-30')).toEqual(['2026-09-03', '2026-09-07', '2026-09-10', '2026-09-14', '2026-09-17'])
  })

  it("repeats weekly on the start's weekday when none is chosen, never before the start", () => {
    const tuesday = rule({ date: '2026-09-15', recurrence: 'weekly' })
    expect(starts([tuesday], '2026-09-01', '2026-09-30')).toEqual(['2026-09-15', '2026-09-22', '2026-09-29'])
  })

  it('repeats monthly on the same day, the 31st on the last day of shorter months', () => {
    const bill = rule({ date: '2026-01-31', recurrence: 'monthly' })
    expect(starts([bill], '2026-01-01', '2026-04-30')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30'])
  })

  it('repeats yearly, a 29 February birthday on the 28th of common years', () => {
    const birthday = rule({ kind: 'birthday', date: '2024-02-29', recurrence: 'yearly' })
    expect(starts([birthday], '2024-01-01', '2028-12-31')).toEqual([
      '2024-02-29',
      '2025-02-28',
      '2026-02-28',
      '2027-02-28',
      '2028-02-29',
    ])
  })

  it('keeps a multi-day event that started before the range, whole', () => {
    const [trip] = expandOccurrences([rule({ date: '2026-08-28', endDate: '2026-09-03' })], '2026-09-01', '2026-09-30')
    expect(trip).toMatchObject({ start: '2026-08-28', end: '2026-09-03', spanDays: 7, key: 'r:2026-08-28' })
  })

  it('gives each occurrence of a recurring multi-day event the same length', () => {
    const weekend = rule({ date: '2026-09-05', endDate: '2026-09-06', recurrence: 'weekly', recurrenceDays: [6] })
    expect(expandOccurrences([weekend], '2026-09-01', '2026-09-14').map((o) => [o.start, o.end])).toEqual([
      ['2026-09-05', '2026-09-06'],
      ['2026-09-12', '2026-09-13'],
    ])
  })

  it('orders a day: importance, then the longest, then all-day, then the time', () => {
    const occurrences = expandOccurrences(
      [
        rule({ id: 'timed', allDay: false, startTime: '09:00' }),
        rule({ id: 'early', allDay: false, startTime: '07:30' }),
        rule({ id: 'allday' }),
        rule({ id: 'long', date: '2026-08-30', endDate: '2026-09-04' }),
        rule({ id: 'urgent', priority: 2, allDay: false, startTime: '18:00' }),
      ],
      '2026-09-01',
      '2026-09-01',
    )
    expect(occurrences.map((o) => o.rule.id)).toEqual(['urgent', 'long', 'allday', 'early', 'timed'])
    expect(compareOccurrences(occurrences[0]!, occurrences[1]!)).toBeLessThan(0)
  })
})

describe('public holidays', () => {
  it('computes Easter', () => {
    expect(easterSunday(2026)).toBe('2026-04-05')
    expect(easterSunday(2027)).toBe('2027-03-28')
  })

  it('lists the French ones in French and the Spanish ones in Spanish', () => {
    const fr = holidaysOf(2026, 'FR')
    expect(fr).toHaveLength(11)
    expect(fr).toContainEqual({ date: '2026-05-14', country: 'FR', name: 'Ascension' })
    expect(fr).toContainEqual({ date: '2026-05-25', country: 'FR', name: 'Lundi de Pentecôte' })
    const es = holidaysOf(2026, 'ES')
    expect(es).toContainEqual({ date: '2026-04-03', country: 'ES', name: 'Viernes Santo' })
    expect(es).toContainEqual({ date: '2026-10-12', country: 'ES', name: 'Fiesta Nacional de España' })
  })

  it("adds Andalucía's own holidays, in Spanish", () => {
    expect(holidaysOf(2026, 'ES-AN')).toEqual([
      { date: '2026-02-28', country: 'ES-AN', name: 'Día de Andalucía' },
      { date: '2026-04-02', country: 'ES-AN', name: 'Jueves Santo' },
    ])
    expect(holidaysBetween('2026-04-01', '2026-04-06').map((h) => `${h.country} ${h.name}`)).toEqual([
      'ES-AN Jueves Santo',
      'ES Viernes Santo',
      'FR Lundi de Pâques',
    ])
  })

  it('keeps both countries on a shared day, each in its language', () => {
    expect(holidaysBetween('2026-10-01', '2026-11-01')).toEqual([
      { date: '2026-10-12', country: 'ES', name: 'Fiesta Nacional de España' },
      { date: '2026-11-01', country: 'ES', name: 'Todos los Santos' },
      { date: '2026-11-01', country: 'FR', name: 'Toussaint' },
    ])
  })
})
