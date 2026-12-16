import type { Familiarity } from './api'

// Mel, 2026-10-05 — the evening lesson's rules, shared so the phone (offline)
// and the PC agree.

// "Je connaissais" with fewer than two right answers out of three is read as
// "Un peu": the QCM says otherwise, so the concept comes back in a week.
export function effectiveFamiliarity(
  tag: Familiarity,
  score: { right: number; total: number } | null | undefined,
): Familiarity {
  if (tag === 'known' && score && score.total > 0 && score.right * 3 < score.total * 2) return 'some'
  return tag
}

function previousDay(key: string): string {
  const date = new Date(`${key}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() - 1)
  return date.toISOString().slice(0, 10)
}

// Evenings in a row with at least one lesson finished (tagged), by the
// lessons' own day. Today not done yet doesn't break it: it counts from
// yesterday until the evening is over.
export function lessonStreak(
  lessons: ReadonlyArray<{ date: string; familiarity: Familiarity | null }>,
  today: string,
): number {
  const done = new Set(lessons.filter((lesson) => lesson.familiarity !== null).map((lesson) => lesson.date))
  let cursor = done.has(today) ? today : previousDay(today)
  let streak = 0
  while (done.has(cursor)) {
    streak += 1
    cursor = previousDay(cursor)
  }
  return streak
}
