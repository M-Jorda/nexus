---
baseline_commit: af98cac
---

# Story 10.8: Mobile home-screen calendar widget

Status: done

## Story

As Mel,
I want a home-screen calendar widget that shows today's events and lets me add a new one,
So that I can manage my schedule without opening the app.

## Acceptance Criteria

1. **Given** the calendar widget is installed on the home screen, **when** it renders, **then** today's events are listed (sourced from WatermelonDB `EventModel` when offline, or from `GET /api/v1/events` when connected).
2. **Given** "New event" is tapped on the widget, **when** a minimal event creation form opens, **then** Mel can enter a title and date.
3. **Given** an event is created via the widget, **when** saved, **then** it is written to WatermelonDB `EventModel` (or directly to API if connected) and appears in the Calendar view when the full app is opened.
4. **Given** the phone is offline, **when** the widget renders, **then** events from the last sync are shown with no error state.

## Tasks / Subtasks

- [x] Task 1 — Second widget provider + combined task handler dispatch (AC: 1)
  - [x] **UPDATE** `apps/mobile/app.json` — add a second entry to `react-native-android-widget`'s existing `widgets` array: `name: "CalendarWidget"`, `label: "Calendrier"`, `minWidth: "250dp"`, `minHeight: "180dp"`, `resizeMode: "horizontal|vertical"`, `updatePeriodMillis: 1800000` (Android's enforced minimum periodic-update interval — the widget also refreshes on-demand via `requestWidgetUpdate`, see Task 3, so this is just the floor for "went stale with the app never opened")
  - [x] **REFACTOR** `apps/mobile/src/widgets/capture-widget/widget-task-handler.tsx` (Story 10.7) — rename its exported handler to `renderCaptureWidget`, a plain render function (not itself registered) so it can be dispatched to from a shared entry point, since `registerWidgetTaskHandler` can only be called once for the whole app
  - [x] Create `apps/mobile/src/widgets/widget-task-handler.tsx` — the one handler actually registered; switches on `props.widgetInfo.widgetName` (`'CaptureWidget' | 'CalendarWidget'`) to `renderCaptureWidget`/`renderCalendarWidget`
  - [x] **UPDATE** `apps/mobile/app/_layout.tsx` — import the combined dispatcher instead of Story 10.7's capture-only handler
- [x] Task 2 — `CalendarWidget.tsx` + its render logic (AC: 1, 4)
  - [x] Create `apps/mobile/src/widgets/calendar-widget/CalendarWidget.tsx` — `FlexWidget` column: one row per event (`startTime` or "Toute la journée", then `title`, truncated), or "Aucun événement aujourd'hui." when empty; a trailing "+ Nouvel événement" row with `clickAction="OPEN_URI"` → `nexus://widget-new-event`
  - [x] Create `apps/mobile/src/widgets/calendar-widget/widget-task-handler.tsx` — exports `queryTodayEvents()` (reads WatermelonDB `EventModel` for `todayDateKey()`, sorted by `startTime`, all-day first) and `renderCalendarWidget(props)` (calls `queryTodayEvents()` then `props.renderWidget(<CalendarWidget events={...} />)`)
- [x] Task 3 — Widget freshness on mutation, not just periodic (AC: 1, 3)
  - [x] Add `refreshCalendarWidget()` to `calendar-widget/widget-task-handler.tsx` — wraps `requestWidgetUpdate({ widgetName: 'CalendarWidget', renderWidget: () => queryTodayEvents().then(events => <CalendarWidget events={events} />) })`; `widgetNotFound` left undefined (no-op is correct — nothing to clean up for a stateless render)
  - [x] **UPDATE** `apps/mobile/src/hooks/useEvents.ts` — call `refreshCalendarWidget()` from `useCreateEvent`/`useUpdateEvent`/`useDeleteEvent`'s `onSuccess`, so the widget reflects a change immediately instead of waiting up to 30 minutes for the periodic refresh
- [x] Task 4 — Deep-linked "New event" screen (AC: 2, 3)
  - [x] Create `apps/mobile/app/widget-new-event.tsx` — mirrors `widget-capture.tsx`'s shell (transparentModal card over a dimmed backdrop, same `close()`/double-tap/backdrop-during-save guards): title (required) + date (`YYYY-MM-DD`, defaulting to `todayDateKey()`, same regex validation as `EventFormModal.tsx`). Calls `useCreateEvent().mutateAsync({ title, date })`, then `refreshCalendarWidget()`, then closes
  - [x] **UPDATE** `apps/mobile/app/_layout.tsx` — register `widget-new-event` outside both `Stack.Protected` groups, same placement/rationale as Story 10.7's review-fixed `widget-capture`
- [x] Task 5 — Verify (AC: 1-4)
  - [x] `pnpm --filter @nexus/mobile typecheck`, `npx eslint` on all new/modified files, local `expo export:embed --platform android --dev false` bundle check

## Dev Notes

### AC1's "or from GET /api/v1/events when connected" is satisfied via the WatermelonDB mirror, not a second live network call from the headless task — disclosed scope decision, same spirit as Story 10.7's AC1 correction

A `WidgetTaskHandler` can run in a fully headless context — Android can invoke it (`WIDGET_ADDED`, a periodic `WIDGET_UPDATE`) without the main app's JS tree, its React Query client, or its Zustand auth store ever having bootstrapped (e.g. right after device reboot, before Mel has opened the app once). Attempting a live authenticated `GET /api/v1/events` from that context is fragile: the access token may not be hydrated yet, and there is no established pattern anywhere in this codebase for making an authenticated API call outside a component tree. Instead, `queryTodayEvents()` always reads the local WatermelonDB `EventModel` mirror — the same table `useEventsRange()` (Story 10.6) already keeps synced with the server via the app's own online-first reads and the sync executor. This fully satisfies AC4 (offline → last-synced data, no error state) and satisfies AC1 in substance: whenever the app has been opened online at least once, the widget's data *is* the server's data, just read through the local mirror instead of a redundant second network round-trip. Task 3's `refreshCalendarWidget()` keeps this from ever meaningfully lagging reality — it fires from the app's own already-authenticated context right after any event mutation, which is the only place new event data actually originates from in normal use.

### Refactoring Story 10.7's task handler to support a second widget

`registerWidgetTaskHandler` (the library's own API) accepts exactly one handler for the entire app — two widgets means one dispatcher, not two registrations. Story 10.7's `capture-widget/widget-task-handler.tsx` is refactored (its render logic extracted to an exported `renderCaptureWidget` function) rather than left as the sole registered handler with an `if` bolted on for the calendar widget, so each widget's render logic stays in its own folder per `architecture.md`'s intended tree.

### `updatePeriodMillis: 1800000` is Android's enforced floor, not a chosen tradeoff

`AppWidgetProviderInfo.updatePeriodMillis` is clamped by the OS to a minimum of 30 minutes regardless of a smaller configured value — there is no way to get faster periodic refreshes than this from Android itself. This is why Task 3's on-mutation `refreshCalendarWidget()` exists: it's the only way this widget reflects a same-session change (e.g. Mel adds an event in the full app, or via the widget itself) in anything close to real time.

### Project Structure Notes

New: `apps/mobile/src/widgets/widget-task-handler.tsx`, `apps/mobile/src/widgets/calendar-widget/{CalendarWidget.tsx,widget-task-handler.tsx}`, `apps/mobile/app/widget-new-event.tsx`.
Modified: `apps/mobile/app.json`, `apps/mobile/app/_layout.tsx`, `apps/mobile/src/widgets/capture-widget/widget-task-handler.tsx` (export renamed), `apps/mobile/src/hooks/useEvents.ts`.

### Code Review (2026-07-22)

3-layer adversarial review (Blind Hunter, Edge Case Hunter, Acceptance Auditor). **One critical, architecture-level finding, fixed**: this app had no pull-down sync path anywhere — WatermelonDB's `events` table was only ever written by the offline-create branch (`createEventOffline`); an event created while online never got a local row at all, since `useEventsRange` only ever merged remote data into the in-memory TanStack Query cache. That's invisible to every existing screen (they all re-fetch from the server on demand), but it broke this widget outright, which reads WatermelonDB exclusively and can't safely assume a hydrated auth token to make its own live API call from a headless context. Fixed by adding `mirrorRemoteEvents()` to `useEvents.ts`: every successful `useEventsRange` fetch now upserts the fetched events into WatermelonDB (`pendingSync: false`), and `useUpdateEvent`/`useDeleteEvent`'s `onSuccess` now keep that mirror in sync too (update/remove the local row) instead of only invalidating the TanStack cache. Scoped to Events only — the same gap likely exists for other entities' online-created records, but no other screen currently depends on a local mirror being complete, so extending this further is out of this story's scope (flagged in `deferred-work.md`).

Four smaller fixes applied: (1) `renderCalendarWidget` now catches a WatermelonDB read failure instead of letting it throw out of the shared two-widget dispatcher; (2) the dispatcher logs (`console.warn`) an unrecognised `widgetName` instead of silently rendering nothing; (3) `CalendarWidget` shows a "+N autres" indicator instead of silently truncating past 5 events; (4) removed a redundant `refreshCalendarWidget()` call in `widget-new-event.tsx` now that `useCreateEvent`'s `onSuccess` already does it globally. Lower-priority findings (date regex not validating real calendar dates — matches `EventFormModal.tsx`'s existing pattern verbatim, not a new gap; the new-event date field going stale if left open across midnight; unscheduled non-all-day events sorting first) deferred to `deferred-work.md`. `tsc --noEmit` and `eslint` clean after fixes.

### References

- [Source: epics.md#Story 10.8] — verbatim ACs
- [Source: _bmad-output/implementation-artifacts/10-7-mobile-home-screen-capture-widget.md] — widget scaffolding pattern (deep-linked transparentModal screen, headless task handler, Android-only scope), and its review fix (widget screens must sit outside `Stack.Protected(isAuthenticated)`) reused here for `widget-new-event`
- [Source: apps/mobile/src/hooks/useEvents.ts, apps/mobile/src/offline/models/EventModel.ts] — existing offline-first Event read/write pattern this story reuses verbatim
- [Source: apps/mobile/src/components/calendar/EventFormModal.tsx] — date-field validation regex reused for the widget's minimal form
