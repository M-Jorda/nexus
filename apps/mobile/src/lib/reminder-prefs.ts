import { DEFAULT_EVENT_REMINDER_TIMES, normalizeReminderTime } from '@nexus/types';
import { database } from '../offline/database';

// Réglages → Rappels (Story 17.5): one switch per kind. A phone preference,
// kept in WatermelonDB's local storage like Apparence — not synced. On by
// default: reminders are the point of dictating a task.
const KEY = 'ui.reminders';

export interface ReminderPrefs {
  tasks: boolean;
  birthdays: boolean;
  // Mel, 2026-10-06: the calendar's events (30 min before, or 9:00).
  events: boolean;
  // Story 32.3: the three steps of event reminders, global (not per event), each
  // with its switch and its time ("HH:MM"). `events` stays the master switch.
  eventsWeekly: boolean; // Sunday report of the coming week
  eventsWeeklyTime: string;
  eventsEve: boolean; // the day before, one per event
  eventsEveTime: string;
  eventsDay: boolean; // the same day (30 min before a timed event, else at this time)
  eventsDayTime: string;
  // Mel, 2026-10-23 — « pourquoi je reçois une notification ? » for a
  // planned session: off unless Mel turns it on.
  workouts: boolean;
  // Story 18.4: the evening before an interview or a code correction.
  revisions: boolean;
  // Epic 20: the coach's weekly review (Sunday) and trend alerts (≤ 1/day).
  coachReview: boolean;
  coachAlerts: boolean;
  // Epic 21: the evening examen (21:30, skipped once done).
  examen: boolean;
  // Mel, 2026-11-14: the day's plan, 08:30 (skipped once made).
  plan: boolean;
  // Epic 24: the Vent question, Sunday 18:30.
  vent: boolean;
  // Epic 25 (Vide): the monthly retreat, the 1st at 09:05.
  retreat: boolean;
  // Epic 25: "le jour du Vide" — no NEXUS notification on that phone day.
  voidDay: string | null;
}

export const DEFAULT_REMINDER_PREFS: ReminderPrefs = {
  tasks: true,
  birthdays: true,
  events: true,
  eventsWeekly: true,
  eventsWeeklyTime: DEFAULT_EVENT_REMINDER_TIMES.weekly,
  eventsEve: true,
  eventsEveTime: DEFAULT_EVENT_REMINDER_TIMES.eve,
  eventsDay: true,
  eventsDayTime: DEFAULT_EVENT_REMINDER_TIMES.day,
  workouts: false,
  revisions: true,
  coachReview: true,
  coachAlerts: true,
  examen: true,
  plan: true,
  vent: true,
  retreat: true,
  voidDay: null,
};

export async function getReminderPrefs(): Promise<ReminderPrefs> {
  const raw = await database.localStorage.get<string>(KEY);
  try {
    const parsed = raw ? (JSON.parse(raw) as Partial<ReminderPrefs>) : {};
    return {
      tasks: typeof parsed.tasks === 'boolean' ? parsed.tasks : true,
      birthdays: typeof parsed.birthdays === 'boolean' ? parsed.birthdays : true,
      events: typeof parsed.events === 'boolean' ? parsed.events : true,
      eventsWeekly: typeof parsed.eventsWeekly === 'boolean' ? parsed.eventsWeekly : true,
      eventsWeeklyTime: normalizeReminderTime(parsed.eventsWeeklyTime, DEFAULT_EVENT_REMINDER_TIMES.weekly),
      eventsEve: typeof parsed.eventsEve === 'boolean' ? parsed.eventsEve : true,
      eventsEveTime: normalizeReminderTime(parsed.eventsEveTime, DEFAULT_EVENT_REMINDER_TIMES.eve),
      eventsDay: typeof parsed.eventsDay === 'boolean' ? parsed.eventsDay : true,
      eventsDayTime: normalizeReminderTime(parsed.eventsDayTime, DEFAULT_EVENT_REMINDER_TIMES.day),
      workouts: typeof parsed.workouts === 'boolean' ? parsed.workouts : false,
      revisions: typeof parsed.revisions === 'boolean' ? parsed.revisions : true,
      coachReview: typeof parsed.coachReview === 'boolean' ? parsed.coachReview : true,
      coachAlerts: typeof parsed.coachAlerts === 'boolean' ? parsed.coachAlerts : true,
      examen: typeof parsed.examen === 'boolean' ? parsed.examen : true,
      plan: typeof parsed.plan === 'boolean' ? parsed.plan : true,
      vent: typeof parsed.vent === 'boolean' ? parsed.vent : true,
      retreat: typeof parsed.retreat === 'boolean' ? parsed.retreat : true,
      voidDay: typeof parsed.voidDay === 'string' ? parsed.voidDay : null,
    };
  } catch {
    return DEFAULT_REMINDER_PREFS;
  }
}

export async function setReminderPrefs(prefs: ReminderPrefs): Promise<void> {
  await database.localStorage.set(KEY, JSON.stringify(prefs));
}
