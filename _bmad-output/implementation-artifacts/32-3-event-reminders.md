# Story 32.3: Event reminders, three steps

Status: review

Requirements: `../planning-artifacts/epics/epic-32-exercise-event-reminders.md` — "Story 32.3".
Global preferences only (not per event): no `Event` field, no API work, no synced data.

## Tasks

- [x] Pure rules in `packages/types/src/event-reminders.ts`: `normalizeReminderTime`, `sundayReportDay`, `weekReportLines`, `weekReportBody`, `duplicateReminderKeys`, `DEFAULT_EVENT_REMINDER_TIMES`, `MERGE_WINDOW_MIN`.
- [x] Prefs (`src/lib/reminder-prefs.ts`, local storage JSON): `eventsWeekly/Eve/Day` (default on) and `eventsWeeklyTime` (18:00), `eventsEveTime` (18:00), `eventsDayTime` (09:00). `events` stays the master switch.
- [x] `src/notifications/reminder-schedule.ts`: every reminder about one event goes through `duplicateReminderKeys`; Sunday report (this Sunday and the next); eve and day steps use the prefs.
- [x] `RemindersSection.tsx`: three rows, each with its switch and a `TextField` time (HH:MM, saved on blur if valid).
- [x] i18n fr / en / es (`reminders.rows.eventsWeekly|eventsEve|eventsDay`, `timeLabel`, `notifs.weekReportTitle|weekReportMore`; `events` hint now "master switch").
- [x] Tests: `apps/api/src/lib/event-reminders.test.ts` (7).
- [x] README (Calendrier line).

## Dev Agent Record

### The coherence rule (documented in `event-reminders.ts`)

- Steps: Sunday report (one notification listing Monday to Sunday), the day before (one per event, key `:eve`), the same day (untimed event: key `:day` at the chosen time; timed event: the existing 30 minutes before, key `:soon`).
- No duplicate: two reminders of one occurrence less than 60 minutes apart are one moment; the most specific is kept (soon > eve > day > "N days before" extra). A day-before reminder falling within 60 minutes of a Sunday report that lists that event is dropped. This also fixes the old double ring of "0 days before" + the 09:00 reminder.
- The old important-event 18:00 evening reminder is now the "day before" step for every event (and for untimed ones); keys unchanged (`:eve`, `:day`, `:soon`, `:remind`) so already scheduled ones are replaced, not doubled.

### Decisions

- Defaults: all three steps on. Behaviour change: every calendar event (kind `event` only; planned sessions keep their old rules: 30 min before or 09:00, evening before only if important and timed) now rings the evening before (was important only); switch it off in Réglages. Turning "same day" off silences the 30-min and morning reminders; turning "day before" off silences the important one too.
- Time for "same day" applies to events without a time only; a timed event keeps 30 min before (the epic's "or shortly before an event with a time").
- Report content: kinds event, deadline, birthday, and workouts if "Séances prévues" is on; absences and tasks excluded. No event that week = no report. Body: up to 6 lines "Lun 09:30 · Title", then "+ N autres".
- Report scheduled for the next two Sundays (the app may stay closed); a report that would not ring (Void day, past) is never registered as "told"; it is exempt from the horizon. HORIZON_DAYS stays 60 (the epic says 14) because it also bounds dated tasks, an older behaviour; see deferred-work.md.
- Review fixes: a report covers only the lines it shows (not "+ N autres"), and drops only the day-before (`eve`) reminder; the `events` master switch also gates the "N days before" extra of events; a timed multi-day event begun before Monday has no time on its Monday line; times accept `18h30`, `18h`, `1830`; the three step rows dim when the master switch is off.
- Times are typed (HH:MM) in a `TextField`, no native picker.

### Not done / uncertain

- No device run; no test of `computeReminders` itself (imports i18n / React Native, mobile has no tests): the rules are tested through `@nexus/types`.
- The cap of 60 scheduled notifications may now cut far-future event reminders when there are many events.

### Checks

`pnpm typecheck` passes; `event-reminders` (7) and `event-form` (13) tests pass; lint and mobile Prettier on touched files: see report.
