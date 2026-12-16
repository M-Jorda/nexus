# Epic 32: Exercise screen, event creation and reminders

Mel, 2026-12-09. Three screens that work but are heavy to use: the exercise sheet shows a history and little else, the
event form asks for everything at once, and the calendar's reminders cannot be tuned. Redone from what already exists,
not from scratch.

Direction chosen by Mel:

- **Exercise sheet**: settings, history and progression, quick actions (32.1).
- **Add an event**: the three things asked every time first (title, date, time); the rest folded (32.2).
- **Reminders**: three steps (Sunday report, the day before, the same day), each configurable in Réglages (32.3).

Stories are delivered in order; each is usable on its own. Local-first throughout: nothing here needs the PC.

## What exists today (read from the code, 2026-12-09)

- `apps/mobile/app/exercises/[id].tsx` (164 lines): the metric's curve, the best hold's curve, the coach card, the own
  photo (30.4), the demonstration, the muscles editor, then every session with the exercise. The rest between sets is
  only set from the session's ⋯ menu; archive/rename live in the exercise list. `Exercise` (`@nexus/types`) holds name,
  trackingType, restSeconds, archived, muscles, coach, coachNotes. kg/lb is a global phone preference
  (`src/lib/units.ts`). There is no equipment, no default sets or reps, no favourite on an exercise.
- `apps/mobile/app/calendar/index.tsx` (499 lines): the month grid, the day's list, tasks. The form is
  `src/components/calendar/EventFormModal.tsx` (604 lines, already `TextField` / `KeyboardModal`): title, date, times,
  kind, category, repeat, priority, automatic rule, "N days before" (deadlines only) — all on one scroll. `Event` has
  **no place field**.
- Notifications: `src/notifications/reminder-schedule.ts` builds the reminders (a pure function, replanned by
  `ReminderSync.tsx`, scheduled by `reminders.ts` with `expo-notifications`, 14-day horizon). For events: 30 minutes
  before one with a time, plus the evening before (18:00) for an important one; 09:00 on the day for one without a time;
  deadlines ring "N days before". One switch `events` in `src/lib/reminder-prefs.ts` (WatermelonDB local storage, not
  synced), shown in `RemindersSection.tsx`. The Sunday coach review and the Vent question already exist as separate
  switches; no Sunday report of the coming week's events.

## Story 32.1: The exercise screen, redone

As Mel, I want an exercise's sheet to show how I do it, how I progress and what I can do with it, so that I stop
digging through menus.

Three blocks, top to bottom, the existing cards (coach, photo, demonstration, muscles) kept beneath them.

**(a) Settings** — one card:
- Equipment (barbell, dumbbell, machine, cable, bodyweight, band, kettlebell, other; or none).
- Rest between sets (the exercise's existing `restSeconds`, same chips as the session's ⋯ menu).
- Load unit: "like the app" (default), kg or lb for this exercise.
- Default sets and reps (a new set of this exercise starts with them when none were done before).
- Favourite and archived (archived keeps the existing `archivedAt`).

**(b) History and progression**:
- The load curve (the existing chart), records (best estimated 1RM, heaviest load, most reps, best volume in a session,
  longest hold, according to the tracking type) with their dates, the last sessions of this exercise (kept list).
- Warm-up, skill and stretch sections stay out of records (30.2 rules, `excludedFromProgress`).

**(c) Quick actions**:
- Swap for a variant: pick another exercise; it replaces this one in the sessions not finished yet (no completed set).
- Duplicate: a copy (muscles, settings, type), named "<name> (copie)".
- Add to a session: one of today's or the planned sessions, or a new one; arrives with the default sets.
- Own photo (30.4): the existing card, moved into the actions.

Data: favourite, equipment, load unit and default sets/reps are new fields on `Exercise`. **This changes a synced
model**: one nullable JSON column `settings` (Prisma `Exercise.settings`, offline `exercises.settings_json` v39, the
exercise sync payload and the hydration). Run `sync-guard`. No other table. The migration is written, not applied here.

Pure rules (`@nexus/types/exercise-settings.ts`): normalising settings, kg/lb for a load, records from the history.

## Story 32.2: The add-event screen, redone

As Mel, I want to add an event in three taps, so that the form stops being a wall.

- Quick entry first: title, date, time (all-day switch) and "Ajouter". Nothing else shown.
- A folded "Plus d'options" section: category, place, repeat, reminders (and what the form already offers: kind, end
  date, priority, automatic rule, description). Opens remembered for the session; editing an event with options set
  opens it.
- Same `TextField` / `KeyboardModal` as today (lint rules).
- `Event` has no place: **a `place` field is a synced field** (Prisma `Event.place`, offline `events.place`, sync
  payload, `@nexus/types` `Event`) — run `sync-guard`. Per-event reminders (see 32.3) would need one more field
  (`reminders`); to decide when starting the story whether the Réglages steps are enough.
- The screen `app/calendar/index.tsx` (499 lines) keeps the month and the day list; the form
  (`EventFormModal.tsx`) is what changes.

Independent of 32.1.

## Story 32.3: Event reminders, three steps

As Mel, I want to be told about the week's events at the moments that help, so that nothing sneaks up on me.

- Three steps, each its own switch in Réglages → Rappels (`reminder-prefs.ts`, local, not synced):
  1. **Sunday report**: the coming week's events listed in one notification (Sunday evening, at a time to choose).
  2. **The day before**: one reminder per event the evening before (time to choose).
  3. **The same day**: the morning of the day (or shortly before an event with a time).
- Local notifications on the phone (`reminder-schedule.ts` → `expo-notifications`), planned offline; no API job.
- The existing rules (30 minutes before, 09:00, deadlines "N days before", the important event's evening before) are
  kept as the same-day and day-before steps rather than duplicated; the `events` switch stays the master one.
- Respects "le jour du Vide" and the 14-day horizon. Reminders already scheduled are replanned by `ReminderSync`.
- Prefs gain the three booleans and two times (local storage JSON, no schema change). A per-event choice of steps
  would need an `Event` field: see 32.2.

Depends on 32.2 only for the per-event option; the Réglages part is independent.
