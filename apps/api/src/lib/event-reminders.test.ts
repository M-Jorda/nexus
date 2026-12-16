import { describe, expect, it } from 'vitest'
import {
  duplicateReminderKeys,
  expandOccurrences,
  normalizeReminderTime,
  sundayReportDay,
  weekReportBody,
  weekReportShownKeys,
  weekReportLines,
  type CalendarRule,
} from '@nexus/types'

const rule = (over: Partial<CalendarRule>): CalendarRule => ({
  id: 'e',
  title: 'Event',
  kind: 'event',
  date: '2026-12-14',
  endDate: null,
  startTime: null,
  endTime: null,
  allDay: true,
  recurrence: null,
  recurrenceDays: [],
  recurrenceUntil: null,
  priority: 0,
  color: null,
  ...over,
})
const H = 3_600_000

describe('normalizeReminderTime', () => {
  it('pads, validates, falls back', () => {
    expect(normalizeReminderTime('9:05', '18:00')).toBe('09:05')
    expect(normalizeReminderTime('24:00', '18:00')).toBe('18:00')
    expect(normalizeReminderTime('18h30', '09:00')).toBe('18:30')
    expect(normalizeReminderTime('9h', '18:00')).toBe('09:00')
    expect(normalizeReminderTime('1830', '09:00')).toBe('18:30')
    expect(normalizeReminderTime('930', '18:00')).toBe('09:30')
    expect(normalizeReminderTime('2560', '18:00')).toBe('18:00')
    expect(normalizeReminderTime('abc', '18:00')).toBe('18:00')
    expect(normalizeReminderTime(undefined, '09:00')).toBe('09:00')
  })
})

describe('sundayReportDay', () => {
  it('is the next Sunday, or the one after once the time has passed', () => {
    expect(sundayReportDay('2026-12-09', 600, '18:00')).toBe('2026-12-13') // Wednesday
    expect(sundayReportDay('2026-12-13', 600, '18:00')).toBe('2026-12-13') // Sunday, before
    expect(sundayReportDay('2026-12-13', 19 * 60, '18:00')).toBe('2026-12-20') // Sunday, after
    expect(sundayReportDay('2026-12-09', 600, '18:00', 1)).toBe('2026-12-20')
  })
})

describe('weekReportLines / weekReportBody', () => {
  const rules = [
    rule({ id: 'a', title: 'Dentist', date: '2026-12-15', allDay: false, startTime: '09:30' }),
    rule({ id: 'b', title: 'Holiday', date: '2026-12-11', endDate: '2026-12-16' }),
    rule({ id: 'c', title: 'Later', date: '2026-12-21' }),
    rule({ id: 'd', title: 'Off', date: '2026-12-14', kind: 'absence' }),
    rule({ id: 'e', title: 'Run', date: '2026-12-14', kind: 'workout' }),
  ]
  const occurrences = expandOccurrences(rules, '2026-12-14', '2026-12-20')
  it('keeps the week after the Sunday, of the kinds asked, in order', () => {
    const lines = weekReportLines(occurrences, '2026-12-13', ['event', 'deadline'])
    expect(lines.map((l) => l.title)).toEqual(['Holiday', 'Dentist'])
    expect(lines[0]?.day).toBe('2026-12-14') // started before Monday: shown Monday
    expect(weekReportLines(occurrences, '2026-12-13', ['workout']).map((l) => l.title)).toEqual(['Run'])
  })
  it('has no time on the Monday line of a timed multi-day event begun earlier', () => {
    const timed = expandOccurrences(
      [rule({ id: 't', title: 'Trip', date: '2026-12-11', endDate: '2026-12-16', allDay: false, startTime: '08:00' })],
      '2026-12-14',
      '2026-12-20',
    )
    const [line] = weekReportLines(timed, '2026-12-13', ['event'])
    expect(line?.day).toBe('2026-12-14')
    expect(line?.time).toBeNull()
  })
  it('lists as shown only the lines before "+ N more"', () => {
    const lines = weekReportLines(occurrences, '2026-12-13', ['event'])
    expect(weekReportShownKeys(lines, 1)).toEqual([lines[0]?.key])
    expect(weekReportShownKeys(lines)).toHaveLength(2)
  })
  it('writes one line per event, capped', () => {
    const lines = weekReportLines(occurrences, '2026-12-13', ['event'])
    const body = weekReportBody(lines, { dayLabel: (d) => d.slice(8), more: (n) => `+${n}` }, 1)
    expect(body).toBe('14 · Holiday\n+1')
    expect(weekReportBody(lines, { dayLabel: (d) => d.slice(8), more: (n) => `+${n}` })).toBe(
      '14 · Holiday\n15 09:30 · Dentist',
    )
  })
})

describe('duplicateReminderKeys: a report only drops the day before', () => {
  it('keeps soon, day and remind near a report', () => {
    const t = Date.parse('2026-12-13T18:00:00Z')
    // One group per step so that only the report window can drop something.
    const items = (['soon', 'eve', 'day', 'remind'] as const).map((step) => ({
      key: step,
      group: `g-${step}`,
      step,
      at: t + 5 * 60_000,
    }))
    const report = { at: t, covers: items.map((i) => i.group) }
    expect([...duplicateReminderKeys(items, [report])]).toEqual(['eve'])
  })
})

describe('duplicateReminderKeys', () => {
  const t = Date.parse('2026-12-14T09:00:00Z')
  it('keeps the most specific of two reminders of one event within the hour', () => {
    const dropped = duplicateReminderKeys([
      { key: 'x:remind', group: 'x', step: 'remind', at: t },
      { key: 'x:day', group: 'x', step: 'day', at: t },
    ])
    expect([...dropped]).toEqual(['x:remind'])
  })
  it('keeps reminders more than an hour apart, and other events', () => {
    const dropped = duplicateReminderKeys([
      { key: 'x:eve', group: 'x', step: 'eve', at: t - 15 * H },
      { key: 'x:day', group: 'x', step: 'day', at: t },
      { key: 'y:day', group: 'y', step: 'day', at: t },
    ])
    expect(dropped.size).toBe(0)
  })
  it('drops a day-before reminder the Sunday report already lists', () => {
    const dropped = duplicateReminderKeys(
      [
        { key: 'x:eve', group: 'x', step: 'eve', at: t },
        { key: 'y:eve', group: 'y', step: 'eve', at: t },
      ],
      [{ at: t + 0.5 * H, covers: ['x'] }],
    )
    expect([...dropped]).toEqual(['x:eve'])
  })
})
