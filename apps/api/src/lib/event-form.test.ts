import { describe, expect, it } from 'vitest'
import { createEventSchema } from '../schemas/event-schema.js'
import { EVENT_PLACE_MAX, eventHasExtras, extraReminderWording, eventTimesFromForm, normalizePlace } from '@nexus/types'

const plain = {
  kind: 'event' as const,
  endDate: null,
  recurrence: null,
  priority: 0,
  autoRule: null,
  remindDaysBefore: null,
  categoryId: null,
  description: null,
  place: null,
  endTime: null,
}

describe('normalizePlace', () => {
  it('trims and collapses spaces', () => {
    expect(normalizePlace('  Salle   12 \n bis ')).toBe('Salle 12 bis')
  })
  it('turns empty, blank or missing into null', () => {
    expect(normalizePlace('')).toBeNull()
    expect(normalizePlace('   ')).toBeNull()
    expect(normalizePlace(null)).toBeNull()
    expect(normalizePlace(undefined)).toBeNull()
  })
  it('cuts at the maximum length', () => {
    expect(normalizePlace('a'.repeat(300))).toHaveLength(EVENT_PLACE_MAX)
  })
})

describe('eventTimesFromForm', () => {
  it('keeps the times of a timed event', () => {
    expect(eventTimesFromForm({ allDay: false, start: '09:30', end: '10:00' })).toEqual({
      allDay: false,
      startTime: '09:30',
      endTime: '10:00',
    })
  })
  it('drops an empty end time', () => {
    expect(eventTimesFromForm({ allDay: false, start: '09:30', end: ' ' }).endTime).toBeNull()
  })
  it('is all day when the switch is on, even with times typed', () => {
    expect(eventTimesFromForm({ allDay: true, start: '09:30', end: '10:00' })).toEqual({
      allDay: true,
      startTime: null,
      endTime: null,
    })
  })
  it('is all day when no start time was chosen', () => {
    expect(eventTimesFromForm({ allDay: false, start: '', end: '10:00' }).allDay).toBe(true)
  })
})

describe('eventHasExtras', () => {
  it('is false for a new form and a plain event', () => {
    expect(eventHasExtras(null)).toBe(false)
    expect(eventHasExtras(plain)).toBe(false)
  })
  it('is true as soon as one option is used', () => {
    expect(eventHasExtras({ ...plain, place: 'Gare' })).toBe(true)
    expect(eventHasExtras({ ...plain, categoryId: 'c' })).toBe(true)
    expect(eventHasExtras({ ...plain, recurrence: 'weekly' })).toBe(true)
    expect(eventHasExtras({ ...plain, priority: 1 })).toBe(true)
    expect(eventHasExtras({ ...plain, kind: 'deadline' })).toBe(true)
    expect(eventHasExtras({ ...plain, remindDaysBefore: 0 })).toBe(true)
    expect(eventHasExtras({ ...plain, description: 'x' })).toBe(true)
    expect(eventHasExtras({ ...plain, endDate: '2026-12-12' })).toBe(true)
    expect(eventHasExtras({ ...plain, autoRule: 'steps' })).toBe(true)
  })
  it('ignores a blank place or description', () => {
    expect(eventHasExtras({ ...plain, place: '  ', description: ' ' })).toBe(false)
  })
})

describe('eventHasExtras with an end time', () => {
  it('opens the options for a timed event', () => {
    expect(eventHasExtras({ ...plain, endTime: '10:30' })).toBe(true)
    expect(eventHasExtras(plain)).toBe(false)
  })
})

describe('extraReminderWording', () => {
  it('says "due" only for a deadline', () => {
    expect(extraReminderWording({ kind: 'deadline', startTime: null, allDay: true })).toBe('deadline')
    expect(extraReminderWording({ kind: 'event', startTime: null, allDay: true })).toBe('dated')
    expect(extraReminderWording({ kind: 'workout', startTime: '18:00', allDay: false })).toBe('timed')
    expect(extraReminderWording({ kind: 'event', startTime: '18:00', allDay: true })).toBe('dated')
  })
})

describe('createEventSchema place', () => {
  it('cuts a long place instead of rejecting it', () => {
    const parsed = createEventSchema.parse({ title: 'x', date: '2026-12-10', place: ` ${'a'.repeat(300)} ` })
    expect(parsed.place).toBe('a'.repeat(EVENT_PLACE_MAX))
  })
})
