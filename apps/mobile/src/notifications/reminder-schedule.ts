import {
  addDays,
  expandOccurrences,
  DEFAULT_EVENT_REMINDER_TIMES,
  duplicateReminderKeys,
  extraReminderWording,
  normalizeReminderTime,
  reminderTimeParts,
  sundayReportDay,
  weekReportBody,
  weekReportLines,
  weekReportShownKeys,
  type Event,
  type EventReminderItem,
  type EventReminderStep,
  type LearningToday,
  type Person,
  type Practice,
  type RevisionEvent,
  type Task,
} from '@nexus/types';
import { L } from '../i18n';
import { weekdayLabels } from '../lib/calendar';

// Story 17.5 (FR-40) — which local reminders to schedule. Pure (no native
// module) so it can be checked on its own. Mel (2026-09-25): a dated task
// without a time rings at 18:00 the day before and 09:00 on the day; with a
// time, at that time. Birthdays at 09:00 on the day. Times are the phone's.

// Android keeps at most ~500 alarms per app; stay far below.
const MAX_SCHEDULED = 60;
const HORIZON_DAYS = 60;
// A timed calendar event rings this long before it starts.
const EVENT_LEAD_MS = 30 * 60_000;

export interface Reminder {
  key: string;
  at: Date;
  title: string;
  body: string;
  url: string;
}

// Names compared without case or accents ("Valérie" / "valerie").
function nameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function at(dateKey: string, hours: number, minutes: number, dayOffset = 0): Date {
  const [y, m, d] = dateKey.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d + dayOffset, hours, minutes, 0, 0);
}

export function computeReminders(
  tasks: Task[],
  people: Person[],
  prefs: {
    tasks: boolean;
    birthdays: boolean;
    events?: boolean;
    // Story 32.3: the three steps of event reminders (default on, see
    // DEFAULT_EVENT_REMINDER_TIMES) and their times.
    eventsWeekly?: boolean;
    eventsWeeklyTime?: string;
    eventsEve?: boolean;
    eventsEveTime?: string;
    eventsDay?: boolean;
    eventsDayTime?: string;
    workouts?: boolean;
    revisions?: boolean;
    coachReview?: boolean;
    examen?: boolean;
    plan?: boolean;
    vent?: boolean;
    retreat?: boolean;
    learning?: boolean;
    voidDay?: string | null;
  },
  now = new Date(),
  revisions: RevisionEvent[] = [],
  // planMade (Mel, 2026-11-14): today's plan made (app/plan.tsx); unknown
  // (undefined) rings no morning reminder.
  practice: (Pick<Practice, 'examenDone' | 'socles'> & { planMade?: boolean }) | null = null,
  // Mel, 2026-09-27 — the calendar's rules (GET /calendar): deadlines ring
  // N days before; an absence silences the Voie's routine reminders.
  calendarEvents: Event[] = [],
  // No longer reminded (Mel, 2026-10-10): kept for the callers.
  _learning: Pick<LearningToday, 'lesson' | 'isToday'> | null = null,
  _flash: Array<{ date: string; question: string }> = [],
): Reminder[] {
  const horizon = new Date(now.getTime() + HORIZON_DAYS * 86_400_000);
  const reminders: Reminder[] = [];
  const localKey = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const today = localKey(now);
  const occurrences = expandOccurrences(
    calendarEvents.map((event) => ({ ...event, color: null })),
    today,
    addDays(today, HORIZON_DAYS),
  );
  const away = new Set<string>();
  for (const occurrence of occurrences) {
    if (occurrence.rule.kind !== 'absence') continue;
    for (let day = occurrence.start; day <= occurrence.end; day = addDays(day, 1)) away.add(day);
  }
  // Story 32.3 — every reminder about one event goes through this list so that
  // duplicateReminderKeys can drop the ones that ring twice for the same moment.
  const eventItems: Array<Reminder & { group: string; step: EventReminderStep }> = [];
  for (const occurrence of occurrences) {
    const rule = occurrence.rule;
    const before = rule.remindDaysBefore;
    if (before === null) continue;
    // The master switch cuts the calendar's event reminders (not the others).
    if (rule.kind === 'event' && !(prefs.events ?? true)) continue;
    const wording = extraReminderWording(rule);
    const date = occurrence.start.split('-').reverse().join('/');
    const body =
      wording === 'deadline'
        ? before === 0
          ? L().socle.notifs.dueToday
          : L().socle.notifs.dueOn(date)
        : wording === 'timed' && rule.startTime
          ? L().socle.notifs.atOn(rule.startTime, date)
          : before === 0
            ? L().socle.notifs.today
            : L().socle.notifs.onDay(date);
    eventItems.push({
      key: `${occurrence.key}:remind`,
      group: occurrence.key,
      step: 'remind',
      at: at(occurrence.start, 9, 0, -before),
      title: before === 0 ? L().socle.notifs.todayTitle(rule.title) : L().socle.notifs.inDays(rule.title, before),
      body,
      url: `/calendar?date=${occurrence.start}`,
    });
  }

  // Mel, 2026-10-06 — the calendar's events and planned sessions: 30 min
  // before one with a time (an important one also the evening before at
  // 18:00), 9:00 on the first day of one without. The « N days before » of any
  // kind is one more reminder, not a replacement; deadlines have only that; absences, birthdays and tasks have their own.
  // Mel, 2026-10-23 — the planned sessions only if Mel turned them on.
  const ringing = new Set([...((prefs.events ?? true) ? ['event'] : []), ...(prefs.workouts ? ['workout'] : [])]);
  // Story 32.3: « la veille » rings for every event (the important one's 18:00
  // was its first form), at Mel's time; « le jour même » is the 30 min before
  // for one with a time, Mel's time for one without (09:00 before).
  const eveOn = prefs.eventsEve ?? true;
  const dayOn = prefs.eventsDay ?? true;
  const eveTime = reminderTimeParts(normalizeReminderTime(prefs.eventsEveTime, DEFAULT_EVENT_REMINDER_TIMES.eve));
  const dayTime = reminderTimeParts(normalizeReminderTime(prefs.eventsDayTime, DEFAULT_EVENT_REMINDER_TIMES.day));
  if (ringing.size > 0) {
    for (const occurrence of occurrences) {
      const rule = occurrence.rule;
      if (!ringing.has(rule.kind)) continue;
      const url = `/calendar?date=${occurrence.start}`;
      const day = occurrence.start.split('-').reverse().slice(0, 2).join('/');
      const timed = Boolean(rule.startTime && !rule.allDay);
      if (rule.kind === 'event') {
        // Story 32.3: the three steps, Mel's times and switches.
        if (dayOn && rule.startTime && timed) {
          const [h, m] = rule.startTime.split(':').map(Number) as [number, number];
          eventItems.push({
            key: `${occurrence.key}:soon`,
            group: occurrence.key,
            step: 'soon',
            at: new Date(at(occurrence.start, h, m).getTime() - EVENT_LEAD_MS),
            title: rule.title,
            body: L().socle.notifs.inThirty(rule.startTime),
            url,
          });
        } else if (dayOn && !timed) {
          eventItems.push({
            key: `${occurrence.key}:day`,
            group: occurrence.key,
            step: 'day',
            at: at(occurrence.start, dayTime[0], dayTime[1]),
            title: rule.title,
            body: occurrence.spanDays > 1 ? L().socle.notifs.todayDays(occurrence.spanDays) : L().socle.notifs.today,
            url,
          });
        }
        if (eveOn) {
          eventItems.push({
            key: `${occurrence.key}:eve`,
            group: occurrence.key,
            step: 'eve',
            at: at(occurrence.start, eveTime[0], eveTime[1], -1),
            title: L().socle.notifs.tomorrowTitle(rule.title),
            body: timed && rule.startTime ? L().socle.notifs.atOn(rule.startTime, day) : L().socle.notifs.tomorrow,
            url,
          });
        }
        continue;
      }
      // Planned sessions keep their own rules: 30 min before one with a time,
      // 09:00 without; the evening before (18:00) only for an important timed one.
      if (rule.startTime && timed) {
        const [h, m] = rule.startTime.split(':').map(Number) as [number, number];
        eventItems.push({
          key: `${occurrence.key}:soon`,
          group: occurrence.key,
          step: 'soon',
          at: new Date(at(occurrence.start, h, m).getTime() - EVENT_LEAD_MS),
          title: rule.title,
          body: L().socle.notifs.inThirty(rule.startTime),
          url,
        });
      } else if (!timed) {
        eventItems.push({
          key: `${occurrence.key}:day`,
          group: occurrence.key,
          step: 'day',
          at: at(occurrence.start, 9, 0),
          title: rule.title,
          body: occurrence.spanDays > 1 ? L().socle.notifs.todayDays(occurrence.spanDays) : L().socle.notifs.today,
          url,
        });
      }
      if (rule.priority >= 1 && timed && rule.startTime) {
        eventItems.push({
          key: `${occurrence.key}:eve`,
          group: occurrence.key,
          step: 'eve',
          at: at(occurrence.start, 18, 0, -1),
          title: L().socle.notifs.tomorrowTitle(rule.title),
          body: L().socle.notifs.atOn(rule.startTime, day),
          url,
        });
      }
    }
  }

  // Story 32.3: the Sunday report — the coming week's events in one
  // notification, this Sunday and the next (the app may stay closed a while).
  const reports: Array<{ at: number; covers: string[] }> = [];
  if ((prefs.eventsWeekly ?? true) && (prefs.events ?? true)) {
    const time = normalizeReminderTime(prefs.eventsWeeklyTime, DEFAULT_EVENT_REMINDER_TIMES.weekly);
    const [h, m] = reminderTimeParts(time);
    const kinds: Array<Event['kind']> = [
      'event',
      'deadline',
      'birthday',
      ...(prefs.workouts ? (['workout'] as const) : []),
    ];
    const labels = weekdayLabels();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    for (let skip = 0; skip < 2; skip++) {
      const sunday = sundayReportDay(today, nowMinutes, time, skip);
      const lines = weekReportLines(
        expandOccurrences(
          calendarEvents.map((event) => ({ ...event, color: null })),
          addDays(sunday, 1),
          addDays(sunday, 7),
        ),
        sunday,
        kinds,
      );
      if (lines.length === 0) continue;
      const when = at(sunday, h, m);
      // A report that will not ring tells nothing: apply the filters first.
      if (when.getTime() <= now.getTime() || (prefs.voidDay && localKey(when) === prefs.voidDay)) continue;
      reports.push({ at: when.getTime(), covers: weekReportShownKeys(lines) });
      reminders.push({
        key: `events:week:${sunday}`,
        at: when,
        title: L().socle.notifs.weekReportTitle(lines.length),
        body: weekReportBody(lines, {
          dayLabel: (key) => labels[(Number(new Date(`${key}T00:00:00Z`).getUTCDay()) + 6) % 7] ?? key,
          more: L().socle.notifs.weekReportMore,
        }),
        url: `/calendar?date=${addDays(sunday, 1)}`,
      });
    }
  }
  const dropped = duplicateReminderKeys(
    eventItems.map(
      (item): EventReminderItem => ({ key: item.key, group: item.group, step: item.step, at: item.at.getTime() }),
    ),
    reports,
  );
  for (const { group: _group, step: _step, ...reminder } of eventItems) {
    if (!dropped.has(reminder.key)) reminders.push(reminder);
  }

  if (prefs.tasks) {
    for (const task of tasks) {
      if (task.done || !task.dueDate) continue;
      const url = '/memoire?tab=taches';
      if (task.dueTime) {
        const [h, m] = task.dueTime.split(':').map(Number) as [number, number];
        reminders.push({
          key: `${task.id}:time`,
          at: at(task.dueDate, h, m),
          title: task.title,
          body: L().socle.notifs.at(task.dueTime),
          url,
        });
      } else {
        reminders.push({
          key: `${task.id}:eve`,
          at: at(task.dueDate, 18, 0, -1),
          title: task.title,
          body: L().socle.notifs.tomorrow,
          url,
        });
        reminders.push({
          key: `${task.id}:day`,
          at: at(task.dueDate, 9, 0),
          title: task.title,
          body: L().socle.notifs.today,
          url,
        });
      }
    }
  }

  // Story 18.4 (FR-39): the evening before an interview or a correction.
  if (prefs.revisions !== false) {
    for (const event of revisions) {
      const what = event.kind === 'interview' ? L().socle.notifs.interview : L().socle.notifs.correction;
      const count = event.itemCount;
      reminders.push({
        key: `${event.eventId}:revision`,
        at: at(event.date, 18, 0, -1),
        title: L().socle.notifs.revisionTitle(what, event.title),
        body: count > 0 ? L().socle.notifs.toReview(count) : L().socle.notifs.nothingToReview,
        url: `/revision/${event.eventId}`,
      });
    }
  }

  // Epic 20 (FR-44): the review is written Sunday 19:00 on the PC.
  if (prefs.coachReview !== false) {
    const sunday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((7 - now.getDay()) % 7), 19, 5, 0, 0);
    if (sunday.getTime() <= now.getTime()) sunday.setDate(sunday.getDate() + 7);
    reminders.push({
      key: 'coach:weekly-review',
      at: sunday,
      title: L().socle.notifs.weeklyTitle,
      body: L().socle.notifs.weeklyBody,
      url: '/coach',
    });
  }

  // Epic 21: the evening examen at 21:30 — tonight unless already done.
  // Mel, 2026-11-14: 30 seconds of taps now, and said so.
  if (prefs.examen !== false && practice && practice.socles.length > 0) {
    const tonight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 21, 30, 0, 0);
    if (practice.examenDone || tonight.getTime() <= now.getTime()) tonight.setDate(tonight.getDate() + 1);
    reminders.push({
      key: 'coach:examen',
      at: tonight,
      title: L().cap.examen.notifTitle,
      body: L().cap.examen.notifBody,
      url: '/examen',
    });
  }

  // Mel, 2026-11-14: the day's plan, made in the morning — 08:30 unless made.
  if (prefs.plan !== false && practice?.planMade !== undefined) {
    const morning = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 8, 30, 0, 0);
    if (practice.planMade || morning.getTime() <= now.getTime()) morning.setDate(morning.getDate() + 1);
    reminders.push({
      key: 'coach:plan',
      at: morning,
      title: L().cap.plan.notifTitle,
      body: L().cap.plan.notifBody,
      url: '/plan',
    });
  }

  // Epic 24: the Vent question, Sunday 18:30.
  if (prefs.vent !== false && practice && practice.socles.length > 0) {
    const sunday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((7 - now.getDay()) % 7), 18, 30, 0, 0);
    if (sunday.getTime() <= now.getTime()) sunday.setDate(sunday.getDate() + 7);
    reminders.push({
      key: 'coach:vent',
      at: sunday,
      title: L().socle.notifs.ventTitle,
      body: L().socle.notifs.ventBody,
      url: '/dictate?mode=vent',
    });
  }

  // Epic 25: the monthly retreat is written on the 1st at 09:00 (PC).
  if (prefs.retreat !== false && practice && practice.socles.length > 0) {
    let first = new Date(now.getFullYear(), now.getMonth(), 1, 9, 5, 0, 0);
    if (first.getTime() <= now.getTime()) first = new Date(now.getFullYear(), now.getMonth() + 1, 1, 9, 5, 0, 0);
    reminders.push({
      key: 'coach:retreat',
      at: first,
      title: L().socle.notifs.retreatTitle,
      body: L().socle.notifs.retreatBody,
      url: '/vide',
    });
  }

  // Mel, 2026-10-10 — « plus aucune notification » for the lessons: no
  // evening lesson, Sunday quiz nor flash question reminders any more.

  if (prefs.birthdays) {
    for (const person of people) {
      if (!person.birthday) continue;
      const [month, day] = person.birthday.split('-').map(Number) as [number, number];
      let when = new Date(now.getFullYear(), month - 1, day, 9, 0, 0, 0);
      if (when.getTime() <= now.getTime()) {
        when = new Date(now.getFullYear() + 1, month - 1, day, 9, 0, 0, 0);
      }
      // 29 Feb in a non-leap year rolls to 1 Mar — acceptable.
      reminders.push({
        key: `${person.id}:birthday`,
        at: when,
        title: L().socle.notifs.birthday(person.name),
        body: L().socle.notifs.birthdayBody,
        url: `/people/${person.id}`,
      });
    } // Mel, 2026-10-06 — a birthday added by hand in the calendar is an event
    // (not a person): it rings the same way, once if the person has it too.
    const known = new Set(
      people.filter((person) => person.birthday).map((person) => `${nameKey(person.name)}|${person.birthday}`),
    );
    for (const occurrence of occurrences) {
      if (occurrence.rule.kind !== 'birthday') continue;
      const name = occurrence.rule.title.replace(/^🎂\s*/u, '').trim();
      if (known.has(`${nameKey(name)}|${occurrence.start.slice(5)}`)) continue;
      reminders.push({
        key: `${occurrence.key}:birthday`,
        at: at(occurrence.start, 9, 0),
        title: L().socle.notifs.birthday(name),
        body: L().socle.notifs.birthdayBody,
        url: `/calendar?date=${occurrence.start}`,
      });
    }
  }

  // Tasks within the next 60 days; a birthday is always within a year, the
  // weekly review within a week.
  // Epic 25: the day of the Void is silent. An absence silences the Voie's
  // routine (examen, Vent); tasks, deadlines and birthdays still ring.
  const routine = new Set(['coach:examen', 'coach:vent']);
  return reminders
    .filter(
      (r) =>
        (!prefs.voidDay || localKey(r.at) !== prefs.voidDay) &&
        !(routine.has(r.key) && away.has(localKey(r.at))) &&
        r.at.getTime() > now.getTime() &&
        (r.key.endsWith(':birthday') ||
          r.key.startsWith('coach:') ||
          r.key.startsWith('events:week:') ||
          r.at.getTime() <= horizon.getTime()),
    )
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, MAX_SCHEDULED);
}
