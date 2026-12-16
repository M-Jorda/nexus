import type { Event } from './entities'

// Story 32.2 — the add-event form's pure rules, shared by the phone (the form)
// and the API (the `place` field is validated and stored the same way).

export const EVENT_PLACE_MAX = 120

// A place as stored: spaces collapsed and trimmed, cut at EVENT_PLACE_MAX, empty = none.
export function normalizePlace(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null
  const place = raw.replace(/\s+/g, ' ').trim().slice(0, EVENT_PLACE_MAX).trim()
  return place.length > 0 ? place : null
}

// The three things asked every time: an event with a time, or all day.
// Without a start time (or with the all-day switch) the event is all day and has no times.
export function eventTimesFromForm(input: { allDay: boolean; start: string; end: string }): {
  allDay: boolean
  startTime: string | null
  endTime: string | null
} {
  const start = input.start.trim()
  const end = input.end.trim()
  const hasTime = !input.allDay && start.length > 0
  return { allDay: !hasTime, startTime: hasTime ? start : null, endTime: hasTime ? end || null : null }
}

// Does an event already use something kept under "Plus d'options"? Then the form opens it.
// A plain event (kind "event", no domain, no place...) keeps it folded.
export function eventHasExtras(
  event: Pick<
    Event,
    | 'kind'
    | 'endDate'
    | 'recurrence'
    | 'priority'
    | 'autoRule'
    | 'remindDaysBefore'
    | 'categoryId'
    | 'description'
    | 'place'
    | 'endTime'
  > | null,
): boolean {
  if (!event) return false
  return (
    event.kind !== 'event' ||
    event.endDate !== null ||
    event.recurrence !== null ||
    event.priority > 0 ||
    event.autoRule !== null ||
    event.remindDaysBefore !== null ||
    event.categoryId !== null ||
    (event.description ?? '').trim().length > 0 ||
    normalizePlace(event.place) !== null ||
    // A timed event: its end time lives in the options too.
    (event.endTime ?? '').length > 0
  )
}

// Wording of the "N days before" reminder (an extra one, on top of the usual ones):
// deadlines say "due", a timed event says its time, anything else just its date.
export function extraReminderWording(rule: {
  kind: Event['kind']
  startTime: string | null
  allDay: boolean
}): 'deadline' | 'timed' | 'dated' {
  if (rule.kind === 'deadline') return 'deadline'
  return rule.startTime && !rule.allDay ? 'timed' : 'dated'
}
