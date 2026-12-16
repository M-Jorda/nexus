import { addDays, compareOccurrences, type Task } from '@nexus/types';
import { database } from '../../offline/database';
import { localCalendarRange } from '../../offline/calendar-repo';
import { buildOccurrences, taskOccurrence, type ViewOccurrence } from '../../lib/calendar-view';

// Mel, 2026-09-25: the calendar widget shows the whole month, like Google
// Calendar's; since 2026-09-29 with each day's titles in its cell (the day's
// list under the month, removed on 2026-10-11).
// Widgets render headless (no auth, no network): events come from the local
// WatermelonDB mirror; tasks live on the PC, so the app caches the dated open
// ones here each time it reads them (notifications/ReminderSync.tsx).

const TASKS_KEY = 'widget.calendar.tasks';
const MONTH_KEY = 'widget.calendar.month';

export interface WidgetTask {
  id: string;
  title: string;
  dueDate: string;
  // Absent from a cache written by an older app.
  dueTime?: string | null;
}

export async function cacheWidgetTasks(tasks: Task[]): Promise<void> {
  const dated: WidgetTask[] = tasks
    .filter((task) => !task.done && task.dueDate)
    .map((task) => ({ id: task.id, title: task.title, dueDate: task.dueDate!, dueTime: task.dueTime }));
  await database.localStorage.set(TASKS_KEY, JSON.stringify(dated));
}

async function readWidgetTasks(): Promise<WidgetTask[]> {
  try {
    const raw = await database.localStorage.get<string>(TASKS_KEY);
    return raw ? (JSON.parse(raw) as WidgetTask[]) : [];
  } catch {
    return [];
  }
}

// Mel, 2026-10-06 — a month picked on the widget holds only a while
// after the last touch, then the widget is back on the current month
// (it once stayed weeks on a month browsed to). Stored "value@ms"; a
// value without its time (older app) counts as expired.
const CHOICE_HOLD_MS = 10 * 60_000;

async function readChoice(key: string, pattern: RegExp, now: number): Promise<string | null> {
  const raw = await database.localStorage.get<string>(key).catch(() => null);
  if (typeof raw !== 'string') return null;
  const [value, at] = raw.split('@');
  if (!value || !pattern.test(value) || !at || now - Number(at) > CHOICE_HOLD_MS) return null;
  return value;
}

async function writeChoice(key: string, value: string | null): Promise<void> {
  if (value === null) await database.localStorage.remove(key);
  else await database.localStorage.set(key, `${value}@${Date.now()}`);
}

// The month the widget shows; the current month unless one was just picked.
export async function getWidgetMonth(now = new Date()): Promise<Date> {
  const value = await readChoice(MONTH_KEY, /^\d{4}-\d{2}$/, now.getTime());
  const match = value ? /^(\d{4})-(\d{2})$/.exec(value) : null;
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, 1) : new Date(now.getFullYear(), now.getMonth(), 1);
}

export async function setWidgetMonth(month: Date | null): Promise<void> {
  await writeChoice(
    MONTH_KEY,
    month === null ? null : `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`,
  );
}

export interface WidgetItem {
  title: string;
  // "HH:MM", null for an all-day event or a task.
  time: string | null;
  task: boolean;
  // Mel, 2026-10-02: a workout shows as a dot in the month's cells — full
  // once done (checked, or a session logged that day), a ring until then.
  workout?: boolean;
  done?: boolean;
}

export interface WidgetCalendar {
  // In the day order (compareOccurrences), the Mémoire tasks included.
  occurrences: ViewOccurrence[];
  // Category id → name, for the list's "· Domaine".
  domains: Map<string, string>;
}

// Mel, 2026-10-07 — the widget draws what the calendar screen draws: the same
// local range (localCalendarRange) through the same rules (buildOccurrences —
// the domains' colors, holidays, birthdays, the Feu deadline, done by hand or
// automatically), plus the dated open tasks cached for it.
export async function calendarOccurrences(from: string, to: string): Promise<WidgetCalendar> {
  const [calendar, tasks] = await Promise.all([localCalendarRange(from, to), readWidgetTasks()]);
  const occurrences = [
    ...buildOccurrences(calendar, from, to),
    ...tasks
      .filter((task) => task.dueDate >= from && task.dueDate <= to)
      .map((task) => taskOccurrence({ ...task, dueTime: task.dueTime ?? null })),
  ].sort(compareOccurrences);
  return {
    occurrences,
    domains: new Map(calendar.categories.map((category) => [category.id, category.name])),
  };
}

// Each day between `from` and `to` (inclusive, "YYYY-MM-DD") with its events
// and open dated tasks, timed ones first by time.
export async function dayItems(from: string, to: string): Promise<Map<string, WidgetItem[]>> {
  const days = new Map<string, WidgetItem[]>();
  const add = (day: string, item: WidgetItem) => days.set(day, [...(days.get(day) ?? []), item]);
  const { occurrences } = await calendarOccurrences(from, to);
  for (const occurrence of occurrences) {
    const { rule } = occurrence;
    const task = rule.source === 'memoire';
    for (let day = occurrence.start; day <= occurrence.end; day = addDays(day, 1)) {
      if (day < from || day > to) continue;
      const timed = !rule.allDay && day === occurrence.start ? rule.startTime : null;
      add(day, {
        title: rule.title,
        time: timed ? timed.slice(0, 5) : null,
        task,
        workout: rule.kind === 'workout',
        done: occurrence.done,
      });
    }
  }
  // All-day first (as in Google Calendar), then by time; tasks last.
  const rank = (item: WidgetItem) => (item.task ? '2' : item.time === null ? '0' : `1${item.time}`);
  for (const items of days.values()) items.sort((a, b) => rank(a).localeCompare(rank(b)));
  return days;
}

// Mel, 2026-10-02 — the 7 coming days (today first), for the week widget.
export async function upcomingDays(today: string): Promise<Array<{ date: string; items: WidgetItem[] }>> {
  const last = addDays(today, 6);
  const items = await dayItems(today, last);
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDays(today, index);
    return { date, items: items.get(date) ?? [] };
  });
}
