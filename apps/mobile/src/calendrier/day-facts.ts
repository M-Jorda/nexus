import { listEventsBetween } from '../offline/events-repo';

// Mel, 2026-11-04 — Calendrier's facts of the day, for the evening's examen.
// For the AI: in French.
// Mel, 2026-11-11 — « certains sont seulement à titre informatif, et je ne
// veux pas qu'on me les rappelle le soir »: only what was lived — an event
// with a time. Birthdays, deadlines, all-day reminders, tasks and the
// planned sessions (Sport brings its own) stay out.
export async function eventsDayFacts(today: string): Promise<string[]> {
  const events = await listEventsBetween(today, today).catch(() => []);
  const lived = events.filter(
    (event) => (event.kind ?? 'event') === 'event' && !event.allDay && !!event.startTime && !event.autoRule,
  );
  return lived.length > 0
    ? [`Rendez-vous vécus : ${lived.map((event) => `${event.startTime} ${event.title}`).join(', ')}`]
    : [];
}
