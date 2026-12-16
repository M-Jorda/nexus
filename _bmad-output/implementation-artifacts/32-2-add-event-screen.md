# Story 32.2: The add-event screen, redone

Status: review

Requirements: `../planning-artifacts/epics/epic-32-exercise-event-reminders.md` — "Story 32.2".
32.1 (exercise screen) and 32.3 (reminders) are NOT part of this story.

## Tasks

- [x] Pure rules in `packages/types/src/event-form.ts`: `EVENT_PLACE_MAX`, `normalizePlace`, `eventTimesFromForm`, `eventHasExtras`; `Event.place` in `entities.ts`, `place?` in `CreateEventRequest` / `UpdateEventRequest`.
- [x] Data and sync (one nullable text column): Prisma `Event.place` + migration `20261209170000_event_place` (written, NOT applied), API `calendarFields` Zod schema (used by REST and by the `/sync` event payload), `calendarData`; `toApiEvent` spreads the row so `place` is returned. Phone: `events.place` (schema v40 + migration), `EventModel.place`, `events-repo` (`fillEvent`, `createEvent`, `toApiEvent`), `local-sync.ts` payload + `fill` (pull / hydration).
- [x] UI `EventFormModal.tsx`: quick entry (title, date, all-day switch, start time, "Ajouter"), then a folded "Plus d'options" (type, domain, place, repeat, end date, end time, importance, validation, reminders, description). Still `TextField` / `KeyboardModal`.
- [x] Calendar day list shows the place in the meta line (`app/calendar/index.tsx`).
- [x] i18n fr / en / es (`calendrier.form`: moreOptions, lessOptions, place, placePlaceholder, reminders, remindersHint; `create` is now "Ajouter").
- [x] Tests: `apps/api/src/lib/event-form.test.ts` (10).
- [x] README (Calendrier line).

## Dev Agent Record

### Decisions

- **Synced model changed (flag for `sync-guard`)**: `Event.place` (nullable text, max 120), end to end like `Exercise.settings` in 32.1. Absent from an older phone = unchanged on the server; an older server rejects nothing (`calendarFields` is not strict) but drops it. Migration written, real DB not migrated.
- **Quick entry** = title, date, all-day switch and start time. End time and end date moved to the folded section (end time only shown when not all day).
- **"Plus d'options" state**: a module variable remembers open/closed for the app session; editing an event that already uses an option (`eventHasExtras`: kind other than event, end date, repeat, importance, validation, reminder, domain, description, place) opens it. The section also opens by itself if a field inside is invalid (otherwise Submit would be disabled with no visible reason).
- **Reminders**: per-event reminders are NOT added (no `reminders` field). The section shows the existing "N days before" field for any kind (it was deadline-only until now; `reminder-schedule.ts` already handles it for any kind) with a hint that the global steps live in Réglages → Rappels (story 32.3).
- **Review fixes**: (1) "N days before" is now a real extra reminder for every kind (it no longer replaces the 30-min / evening-before ones); its wording depends on the kind (`extraReminderWording` in `@nexus/types`: deadline = "due", timed = "At HH:MM on dd/mm", else "On dd/mm"; new `notifs.onDay` in fr/en/es). (2) `optionsInvalid` also covers an invalid end time / range; `eventHasExtras` counts `endTime`. (3) The "Moins d'options" toggle is hidden while an invalid field keeps the section open. (4) `local-sync.ts` only sets `place` when the server sent it (`!== undefined`): **deploy order matters, the API must be migrated and deployed before the APK**, otherwise an old server would wipe nothing but a pull could never carry places. (5) The API no longer rejects a long place: `normalizePlace` cuts it (transform).
- Place is normalised the same way on the phone and the API (`normalizePlace`: collapse spaces, trim, 120 chars, empty = none).
- The screen `app/calendar/index.tsx` is unchanged except the place in the day list.

### Not done / uncertain

- No integration test of the `/sync` round trip for `place` (needs the migrated test database).
- No device run; the mobile app has no automated tests.
- Widget quick-add (`widget-new-event.tsx`) untouched: no place there.
- The "Plus d'options" label is not animated.

### Checks

`pnpm typecheck` passes; `event-form` (13, incl. end-time extras, reminder wording, long place) and `calendar-rules` (12) pass; `pnpm lint`: only the pre-existing findings (energy-service.ts, note-sort.ts); mobile Prettier clean on touched files. `@nexus/types` dist rebuilt, Prisma client regenerated (no DB touched).
