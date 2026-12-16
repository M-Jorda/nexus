import type { CalendarRangeResponse } from './api'
import type { EventAutoRule } from './calendar'
import type { Event } from './entities'
import { addDays, expandOccurrences } from './calendar'

// Story 27.2 — the calendar's automatic checks, computed from already-loaded
// rows, shared by the API (calendar-service.ts) and the phone.

export interface AutoRuleData {
  // Sessions with at least one set done.
  workoutDays: readonly string[]
  steps: ReadonlyArray<{ date: string; steps: number | null }>
  stepsGoal: number
  weighInDays: readonly string[]
  mealDays: readonly string[]
  examenDays: readonly string[]
}

// The days each automatic rule is met on.
export function autoRuleDays(data: AutoRuleData): Record<EventAutoRule, Set<string>> {
  return {
    workout: new Set(data.workoutDays),
    steps: new Set(data.steps.filter((row) => (row.steps ?? 0) >= data.stepsGoal).map((row) => row.date)),
    weighIn: new Set(data.weighInDays),
    meals: new Set(data.mealDays),
    examen: new Set(data.examenDays),
  }
}

// The occurrences of [from, to] a rule checks: those up to today (a future
// one is never done), from where the rules' days must be loaded.
export function autoRange(events: readonly Event[], from: string, to: string, today: string) {
  const occurrences = expandOccurrences(
    events.filter((event) => event.autoRule !== null).map((event) => ({ ...event, color: null })),
    from,
    to < today ? to : today,
  )
  const earliest = occurrences.reduce((min, occurrence) => (occurrence.start < min ? occurrence.start : min), from)
  return { occurrences, earliest }
}

// Checked by hand first; an occurrence a rule meets on any of its days up to
// today is checked automatically.
export function rangeCompletions(
  manual: ReadonlyArray<{ eventId: string; date: string }>,
  auto: ReturnType<typeof autoRange>['occurrences'],
  met: Record<EventAutoRule, Set<string>> | null,
  today: string,
): CalendarRangeResponse['completions'] {
  const completions: CalendarRangeResponse['completions'] = manual.map((row) => ({
    key: `${row.eventId}:${row.date}`,
    source: 'manual' as const,
  }))
  if (!met) return completions
  const checked = new Set(completions.map((completion) => completion.key))
  for (const occurrence of auto) {
    if (checked.has(occurrence.key)) continue
    const days = met[occurrence.rule.autoRule!]
    if (!days) continue
    for (let day = occurrence.start; day <= occurrence.end && day <= today; day = addDays(day, 1)) {
      if (days.has(day)) {
        completions.push({ key: occurrence.key, source: 'auto' })
        break
      }
    }
  }
  return completions
}
