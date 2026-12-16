# Epic 10: Mobile Offline Mode & Auto-Sync

Mel's mobile app works fully offline for all create operations, syncs automatically on reconnection, and offers home-screen widgets for instant capture and calendar access.

## Story 10.1: WatermelonDB setup, models, and network monitor

As a developer,
I want WatermelonDB configured with all offline entity models and a network-change listener,
So that every entity can be created offline and sync can trigger automatically on reconnection.

**Acceptance Criteria:**

**Given** the mobile app starts, when `offline/database.ts` initialises,
**Then** the WatermelonDB SQLite database is created with tables for `NoteModel`, `DreamModel`, `HabitLogModel`, `MealEntryModel`, `ExerciseSetModel`, and `EventModel`.

**Given** each WatermelonDB model, when a record is created,
**Then** it is assigned a UUID v4 (via `crypto.randomUUID()`) and tracked as a local change (visible to `unsyncedChanges()`).

**Given** `offline/network-monitor.ts` uses `@react-native-community/netinfo`, when the network state transitions from disconnected to connected,
**Then** a sync trigger event is emitted (subscribed to by `sync-executor.ts`).

**Given** the app is force-closed and relaunched, when WatermelonDB initialises,
**Then** all previously created offline records (including their `pending_sync` state) are still present.

---

## Story 10.2: Sync API endpoint with idempotency

As Mel,
I want the PC API to accept a batch of offline operations safely and idempotently,
So that syncing is retryable without creating duplicates.

**Acceptance Criteria:**

**Given** `POST /api/v1/sync` with `{ operations: [{ idempotencyKey, operationType, entityType, entityId, payload, clientTimestamp }] }`,
**When** processed,
**Then** each operation is applied to the correct PostgreSQL table and `{ data: { results: [...], processedAt }, error: null }` is returned.

**Given** the same `idempotencyKey` is sent in a second request,
**When** the sync endpoint checks the `SyncOperation` audit table,
**Then** the operation is returned as `{ idempotencyKey, success: true }` without reprocessing.

**Given** two operations for the same `entityId` with different `clientTimestamp` values,
**When** conflict resolution runs,
**Then** the operation with the later `clientTimestamp` wins (last-write-wins).

**Given** one operation in a batch has an invalid payload (Zod validation fails),
**When** the batch is processed,
**Then** that operation returns `{ success: false, error: 'VALIDATION_ERROR' }` but all other operations in the batch succeed.

**Given** up to 50 operations in a batch, when the sync endpoint processes them,
**Then** the total processing time is under 10 seconds.

---

## Story 10.3: Sync executor and auto-sync on network reconnection

As Mel,
I want my phone to automatically sync pending entries when I return home and join my home WiFi,
So that I never have to manually trigger sync.

**Acceptance Criteria:**

**Given** the network monitor emits a "connected" event, when `sync-executor.ts` is triggered,
**Then** `database.unsyncedChanges()` is read, a `SyncOperation[]` batch is built, and `POST /api/v1/sync` is called.

**Given** the sync response contains all `success: true` results, when applied,
**Then** WatermelonDB records are marked as synced (no longer appear in `unsyncedChanges()`).

**Given** the access token is expired when sync triggers, when the Axios interceptor fires,
**Then** a silent token refresh is performed before the sync request is sent.

**Given** the sync call fails (network drops mid-sync), when the next reconnect occurs,
**Then** the same pending entries are retried (idempotency keys prevent duplicates).

---

## Story 10.4: Sync status bar and sync badge

As Mel,
I want to always know whether my phone is offline, syncing, or fully synced,
So that I can trust my data is safe.

**Acceptance Criteria:**

**Given** the phone is offline, when the Dashboard header renders,
**Then** the `SyncStatusBar` shows an amber dot + "Offline — data from last sync."

**Given** sync is in progress, when the `SyncStatusBar` updates,
**Then** an animated icon + "Syncing…" is shown.

**Given** sync completes successfully, when the `SyncStatusBar` updates,
**Then** "Synced." is shown and the bar auto-dismisses after 3 seconds.

**Given** pending sync entries exist, when the Dashboard tab icon renders,
**Then** an 8px warning-yellow dot (the sync badge) is shown on the tab icon — presence only, no count label.

**Given** the `SyncStatusBar` is in any state, when the user interacts with the app,
**Then** it never blocks or intercepts any taps on the content beneath it.

---

## Story 10.5: Offline Note creation via WatermelonDB

As Mel,
I want to create notes on my phone when offline with no data loss,
So that I can capture thoughts anywhere even without a connection.

**Acceptance Criteria:**

**Given** the phone is offline, when text is entered in the CaptureSheet and saved,
**Then** a `NoteModel` record is written to WatermelonDB with a client-generated UUID, `pending_sync: true`, and `createdAt` set to the current device time.

**Given** a note is saved offline, when the app is force-closed and relaunched,
**Then** the note is still visible in the Capture Hub Notes list (read from WatermelonDB).

**Given** the phone reconnects and sync runs, when `POST /api/v1/sync` succeeds,
**Then** the note appears in the server-side Notes list and the WatermelonDB record is marked as synced.

**Given** the Notes list is loaded while offline, when no network connection exists,
**Then** WatermelonDB entries are displayed without error or loading spinner (data is local).

---

## Story 10.6: Offline creation for Dreams, HabitLogs, MealEntries, ExercisesSets, and Events

As Mel,
I want to create any type of entry offline so that all modules work without a PC connection.

**Acceptance Criteria:**

**Given** the phone is offline, when a Dream is saved from the Dream Entry screen,
**Then** a `DreamModel` is written to WatermelonDB with `pending_sync: true`.

**Given** the phone is offline, when a habit check circle is tapped in the Habitudes tab,
**Then** a `HabitLogModel` entry is created in WatermelonDB for that habit and date.

**Given** the phone is offline, when a meal entry is manually added in the Nutrition diary,
**Then** a `MealEntryModel` is created in WatermelonDB.

**Given** the phone is offline, when an event is created from the Calendar screen,
**Then** an `EventModel` is created in WatermelonDB.

**Given** all 5 entity types have pending offline records, when sync runs on reconnect,
**Then** all are successfully included in a single `POST /api/v1/sync` batch.

**Given** any offline entity, when the app is force-closed before sync,
**Then** the WatermelonDB record persists and is included in the next sync attempt after relaunch.

---

## Story 10.7: Mobile home-screen capture widget

As Mel,
I want a home-screen widget that lets me create a Note or Dream without opening the app,
So that capture takes under 5 seconds even from my phone's home screen.

**Acceptance Criteria:**

**Given** the capture widget is installed on the iOS or Android home screen (via Expo WidgetKit / Glance),
**When** "New note" is tapped on the widget,
**Then** a minimal text entry UI opens (OS widget context).

**Given** text is entered and saved via the widget, when the save action is confirmed,
**Then** a `NoteModel` entry is written to the shared WatermelonDB container with `pending_sync: true`.

**Given** the full NEXUS app is opened after widget capture, when the Capture Hub loads,
**Then** the widget-created note is visible in the Notes list.

**Given** the phone is offline when the widget is used, when the entry is saved,
**Then** it is stored locally and syncs automatically when reconnected.

---

## Story 10.8: Mobile home-screen calendar widget

As Mel,
I want a home-screen calendar widget that shows today's events and lets me add a new one,
So that I can manage my schedule without opening the app.

**Acceptance Criteria:**

**Given** the calendar widget is installed on the home screen, when it renders,
**Then** today's events are listed (sourced from WatermelonDB `EventModel` when offline, or from `GET /api/v1/events` when connected).

**Given** "New event" is tapped on the widget, when a minimal event creation form opens,
**Then** Mel can enter a title and date.

**Given** an event is created via the widget, when saved,
**Then** it is written to WatermelonDB `EventModel` (or directly to API if connected) and appears in the Calendar view when the full app is opened.

**Given** the phone is offline, when the widget renders,
**Then** events from the last sync are shown with no error state.

---
