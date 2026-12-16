import {
  addDays,
  type CalendarRangeResponse,
  type CalendarRule,
  type Event,
  expandOccurrences,
  holidaysBetween,
  type HolidayCountry,
  type Occurrence,
} from '@nexus/types';
import { L } from '../i18n';
import { formatDate } from '../i18n/format';

// Mel, 2026-09-27 — what the calendar screen draws, from GET /calendar and the
// shared rules (@nexus/types calendar.ts). Pure: no React, no clock.

export const HOLIDAY_COLOR = '#9CA3AF';
export const BIRTHDAY_COLOR = '#EC4899';
export const DEADLINE_COLOR = '#EF4444';
const EVENT_COLOR = '#FF6B1A';

export interface ViewRule extends CalendarRule {
  // The stored event behind it; null for a birthday, a holiday, the Feu.
  event: Event | null;
  // A holiday's country, drawn as its flag before the name (Flag.tsx).
  flag?: HolidayCountry;
  source: 'event' | 'birthday' | 'holiday' | 'battle' | 'memoire';
}

export interface ViewOccurrence extends Occurrence<ViewRule> {
  done: boolean;
  doneSource: 'manual' | 'auto' | null;
}

export function buildOccurrences(data: CalendarRangeResponse, from: string, to: string): ViewOccurrence[] {
  const colorOf = new Map(data.categories.map((category) => [category.id, category.color]));
  const birthdayColor =
    data.categories.find((category) => category.name.toLowerCase().startsWith('anniv'))?.color ?? BIRTHDAY_COLOR;
  const plain = {
    endDate: null,
    startTime: null,
    endTime: null,
    allDay: true,
    recurrenceDays: [],
    recurrenceUntil: null,
    event: null,
  };

  const rules: ViewRule[] = [
    ...data.events.map((event) => ({
      ...event,
      // Mel, 2026-10-06: a birthday added by hand looks like the people's.
      title: event.kind === 'birthday' && !event.title.startsWith('🎂') ? `🎂 ${event.title}` : event.title,
      color:
        (event.categoryId && colorOf.get(event.categoryId)) ||
        (event.kind === 'birthday' ? birthdayColor : EVENT_COLOR),
      event,
      source: 'event' as const,
    })),
    // 2000 is a leap year: a 29 February birthday keeps its day.
    ...data.birthdays.map((person) => ({
      ...plain,
      id: `birthday-${person.personId}`,
      title: `🎂 ${person.name}`,
      kind: 'birthday' as const,
      date: `2000-${person.birthday}`,
      recurrence: 'yearly' as const,
      priority: 0,
      color: birthdayColor,
      source: 'birthday' as const,
    })),
    ...holidaysBetween(from, to).map((holiday) => ({
      ...plain,
      id: `holiday-${holiday.country}-${holiday.date}`,
      title: holiday.name,
      flag: holiday.country,
      kind: 'event' as const,
      date: holiday.date,
      recurrence: null,
      priority: 0,
      color: HOLIDAY_COLOR,
      source: 'holiday' as const,
    })),
    // Mel, 2026-10-10 — Cap: every project's deadline.
    ...(data.battles ?? (data.battle ? [data.battle] : [])).map((battle) => ({
      ...plain,
      id: `battle-${battle.id}`,
      title: `⚔ ${battle.title}`,
      kind: 'deadline' as const,
      date: battle.deadline,
      recurrence: null,
      priority: 2,
      color: DEADLINE_COLOR,
      source: 'battle' as const,
    })),
  ];

  const done = new Map(data.completions.map((completion) => [completion.key, completion.source]));
  return expandOccurrences(rules, from, to).map((occurrence) => ({
    ...occurrence,
    done: done.has(occurrence.key),
    doneSource: done.get(occurrence.key) ?? null,
  }));
}

// A checkbox shows on what is meant to be done, not on a plain appointment.
export function isCheckable(occurrence: ViewOccurrence): boolean {
  const { rule } = occurrence;
  return (
    rule.source === 'event' &&
    (rule.kind === 'task' ||
      rule.kind === 'workout' ||
      rule.kind === 'deadline' ||
      (rule.event?.autoRule ?? null) !== null)
  );
}

export interface WeekBar {
  occurrence: ViewOccurrence;
  lane: number;
  // Columns 0 (Monday) … 6 (Sunday) inside the week.
  col: number;
  span: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
}

// One week's bars, in the day order (importance, then length…): each goes
// below whatever is already on any of its days — never back up into a gap —
// so in every day's column what comes first in the order is drawn above
// (Mel: the longest on top, the most important above even that). Lanes
// past `maxLanes` become a "+N" per day.
export function layoutWeek(
  occurrences: ViewOccurrence[],
  monday: string,
  maxLanes: number,
): { bars: WeekBar[]; hidden: number[] } {
  const sunday = addDays(monday, 6);
  const height = [0, 0, 0, 0, 0, 0, 0];
  const bars: WeekBar[] = [];
  const hidden = [0, 0, 0, 0, 0, 0, 0];
  for (const occurrence of occurrences) {
    if (occurrence.end < monday || occurrence.start > sunday) continue;
    const first = occurrence.start < monday ? monday : occurrence.start;
    const last = occurrence.end > sunday ? sunday : occurrence.end;
    const col = daysFrom(monday, first);
    const span = daysFrom(first, last) + 1;
    const lane = Math.max(...height.slice(col, col + span));
    for (let c = col; c < col + span; c += 1) height[c] = lane + 1;
    if (lane >= maxLanes) {
      for (let c = col; c < col + span; c += 1) hidden[c]! += 1;
      continue;
    }
    bars.push({
      occurrence,
      lane,
      col,
      span,
      continuesBefore: occurrence.start < monday,
      continuesAfter: occurrence.end > sunday,
    });
  }
  return { bars, hidden };
}

function daysFrom(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

// "Toute la journée", "9:00 – 10:30", "du 24 au 28 sept."
export function occurrenceTime(occurrence: ViewOccurrence): string {
  const { rule } = occurrence;
  const hours =
    rule.allDay || !rule.startTime
      ? L().calendrier.form.allDay
      : rule.endTime
        ? `${rule.startTime} – ${rule.endTime}`
        : rule.startTime;
  if (occurrence.spanDays <= 1) return hours;
  const format = (key: string, withMonth: boolean) =>
    formatDate(new Date(`${key}T00:00:00Z`), {
      timeZone: 'UTC',
      day: 'numeric',
      ...(withMonth ? { month: 'short' } : {}),
    });
  const sameMonth = occurrence.start.slice(0, 7) === occurrence.end.slice(0, 7);
  return L().calendrier.screen.range(format(occurrence.start, !sameMonth), format(occurrence.end, true));
}

export const TASK_COLOR = '#64748B';

// A dated Mémoire task, drawn in the grid like a one-day bar.
export function taskOccurrence(task: {
  id: string;
  title: string;
  dueDate: string;
  dueTime: string | null;
}): ViewOccurrence {
  const rule: ViewRule = {
    id: `task-${task.id}`,
    title: task.title,
    kind: 'task',
    date: task.dueDate,
    endDate: null,
    startTime: task.dueTime,
    endTime: null,
    allDay: task.dueTime === null,
    recurrence: null,
    recurrenceDays: [],
    recurrenceUntil: null,
    priority: 0,
    color: TASK_COLOR,
    event: null,
    source: 'memoire',
  };
  return { rule, start: task.dueDate, end: task.dueDate, spanDays: 1, key: rule.id, done: false, doneSource: null };
}
