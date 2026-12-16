import { Frequency } from './enums'

// Epic 26 (local-first), shared since Story 27.2: the API's streak rule
// (habit-service.ts::computeStreak, checked equal on 2000 random histories)
// on day keys ("YYYY-MM-DD"): walk back one period (day or ISO week) from
// the latest log while each period has a completed one.

function addDays(key: string, days: number): string {
  const date = new Date(`${key}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// Monday-anchored ISO week, e.g. "2026-W40".
export function weekKey(key: string): string {
  const anchor = new Date(`${key}T00:00:00.000Z`);
  const isoDay = anchor.getUTCDay() || 7;
  anchor.setUTCDate(anchor.getUTCDate() + 1 - isoDay);
  const yearStart = Date.UTC(anchor.getUTCFullYear(), 0, 1);
  const week = Math.ceil((Math.round((anchor.getTime() - yearStart) / 86_400_000) + 1) / 7);
  return `${anchor.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function computeStreak(logs: ReadonlyArray<{ date: string; completed: boolean }>, frequency: string): number {
  if (logs.length === 0) return 0;
  const weekly = frequency === Frequency.WEEKLY;
  const keyOf = weekly ? weekKey : (key: string) => key;
  const done = new Set(logs.filter((log) => log.completed).map((log) => keyOf(log.date)));
  let cursor = logs.reduce((latest, log) => (log.date > latest ? log.date : latest), logs[0]!.date);
  let streak = 0;
  while (done.has(keyOf(cursor))) {
    streak += 1;
    cursor = addDays(cursor, weekly ? -7 : -1);
  }
  return streak;
}

// Whether today (daily) or this week (weekly) has a completed log.
export function completedThisPeriod(
  logs: ReadonlyArray<{ date: string; completed: boolean }>,
  frequency: string,
  today: string,
): boolean {
  const keyOf = frequency === Frequency.WEEKLY ? weekKey : (key: string) => key;
  return logs.some((log) => log.completed && keyOf(log.date) === keyOf(today));
}
