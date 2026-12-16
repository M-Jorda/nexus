# Requirements Inventory

## Functional Requirements

FR-1: Mel can type a free-text Note from any main screen and save it in one tap. The system timestamps the entry automatically. Mel can edit or delete any existing Note after creation.
FR-2: Mel can record a voice note; the system transcribes it to text using a local Whisper engine. In Offline Mode, the audio file is saved locally and queued for transcription after Sync.
FR-3: The system assigns one or more category tags and detects the content language of each Note upon creation.
FR-4: Mel can create a Note or Dream entry from a mobile home-screen widget without opening the app.
FR-5: Mel can create a Dream with: title, narrative (text or voice), emotions (multi-select + custom additions), symbols (free tags), and clarity rating (1–5).
FR-6: Mel can search Dreams by keyword (title or narrative), emotion tag, or symbol tag.
FR-7: Mel can create a Habit with name, icon, colour, and frequency (daily or weekly). He can edit or archive Habits.
FR-8: Mel can mark a Habit as completed or skipped for the current day from the Dashboard or Habits screen.
FR-9: Each Habit displays its current Streak and a heatmap calendar (last 90 days) showing completion density.
FR-10: Mel can search for a food item by name; the system queries the Ingredient API and returns matches with calories and macros.
FR-11: Mel can scan a product barcode with his phone camera to retrieve the matching Ingredient from the API.
FR-12: Mel can add one or more Meal Entries to a daily Meal Log, specifying meal type, quantity, and unit. The system calculates daily calorie and macro totals.
FR-13: Mel can create a Workout Log (name, date, optional note and perceived effort 1–10), add Exercises from a pre-seeded, user-extensible catalog, and record each Set individually per the Exercise's tracking type (reps + weight, bodyweight reps with added load/assistance, duration, or distance + duration + elevation). A session can be started from scratch or by repeating a past one (pre-filled, not-yet-completed sets). Works offline. *(Rewritten 2026-09-23.)*
FR-14: The Dashboard and Nutrition screen display daily calorie and macro totals vs. Mel's configured targets.
FR-15: Mel can create an Event with title, date, optional start/end time, and optional description. He can edit or delete Events.
FR-16: The calendar screen offers a monthly view and a weekly view.
FR-17: The Dashboard displays today's Events and upcoming Events for the next 7 days.
FR-18: Mel can view today's Events and create a new Event from a mobile home-screen widget.
FR-19: The system analyses Entries and creates Edges between semantically similar Nodes using an embedding model (Gemini embeddings since Epic 16; nomic-embed-text via Ollama originally). Edges computed asynchronously.
FR-20: Mel can pan, zoom, click a Node to open its Entry, and filter the graph by Entry type.
FR-21: The Dashboard displays: pending Habits for today, today's Events + next 7 days, latest Notes (last 3), daily nutrition totals vs. targets, and active Streaks.
FR-22: A prominent Quick Capture button is accessible from the Dashboard without scrolling on any screen size.
FR-23: Mel authenticates with email + password. The system issues a 15-min access token and a rotating 7-day refresh token.
FR-24: Mel can enable TOTP-based 2FA compatible with standard authenticator apps.
FR-25: All create operations (Notes, Dreams, Meal Entries, Habit check-ins, Events, Workout Logs and their Sets) are available in Offline Mode on mobile.
FR-26: When the mobile app detects the PC backend is reachable on the local network, it automatically syncs all pending Entries.
FR-27: The mobile app displays a visible indicator when in Offline Mode, when Sync is in progress, and when Sync completes.
FR-28: Mel can create a Person with name (required), photo, useful links, relation type, and free note; edit or delete it.
FR-29: Mel can tag Persons via `@mention` in Notes, Dreams, and Events; each Person's profile lists the Entries that mention them.
FR-30: While logging a session on mobile, Mel sees each Set's previous performance (offline), checks Sets off in one tap, and has a rest timer (per-Exercise duration, vibrates at the end even in background), a session stopwatch, and a hold stopwatch.
FR-31: Mel can see an Exercise's history and progression chart (e1RM, max reps, longest hold, best pace) on web and mobile; only completed Sets count.

## Non-Functional Requirements

NFR-1: Privacy — All data stays on local hardware. No telemetry, no analytics. The only external network call is to the Ingredient API (product lookups only — no PII transmitted).
NFR-2: Performance — Dashboard loads within 2s; entry appears in Notes list within 1s of saving; voice transcription returned within 5s for clips under 60s when connected; barcode resolves within 3s; ingredient search results within 2s; graph renders ≤500 nodes without perceptible lag.
NFR-3: Security — HTTPS not required on LAN (A-8). JWT + optional TOTP 2FA. Data at rest encrypted at OS/filesystem level. Refresh token stored httpOnly (web) / Expo SecureStore (mobile).
NFR-4: Multilingual — UI is French-only in V1 (interface language switching deferred to V1.5 per PRD §6.2, 2026-07-20 decision — no epic/story ever existed for it). Entry content language detected automatically (franc-min) and stored as metadata. Search and tagging are language-agnostic.
NFR-5: Offline durability — No data is lost on mobile if the app is force-closed while in Offline Mode. Audio files are stored in Expo FileSystem before the sync queue.

## Additional Requirements (Architecture)

ARCH-1: pnpm workspace monorepo with shared `@nexus/types` package — all entity types, API DTOs, sync operation types, and BullMQ job payload types are defined once and imported by all three apps.
ARCH-2: Docker Compose orchestrates 7 services: postgres, neo4j, redis, whisper, api, web, nginx.
ARCH-3: All entity IDs are UUID v4 generated with `crypto.randomUUID()`. Mobile generates IDs client-side for offline support; server accepts pre-assigned IDs on sync.
ARCH-4: BullMQ (Redis-backed) handles all async jobs: `generate-embeddings`, `transcribe-audio`, `sync-graph-node`, `delete-graph-node`, `compute-graph-edges`. Jobs are never processed inline in request handlers.
ARCH-5: WatermelonDB (SQLite-backed) is the mobile offline store for all 6 entity types.
ARCH-6: All API responses use the envelope `{ data: T, error: null }` (success) or `{ data: null, error: { code, message, statusCode } }` (error). No bare returns.
ARCH-7: Open Food Facts is proxied exclusively through the API — never called from web or mobile clients directly.
ARCH-8: Whisper runs as the `onerahmet/openai-whisper-asr-webservice` Docker container on port 9000. Only `whisper-client.ts` calls it, invoked only from `transcription-worker.ts`.
ARCH-9: Pinia (web) and Zustand (mobile) hold UI/session state only. TanStack Query owns all server-fetched data.
ARCH-10: `franc-min` for language detection; keyword-based rules for category tagging in V1.
ARCH-11: Sync endpoint (`POST /api/v1/sync`) uses idempotency keys (UUID v4) to make operations safe to retry. Last-write-wins conflict resolution via `clientTimestamp`.

## UX Design Requirements

UX-DR1: Tailwind CSS config registers all DESIGN.md color tokens as CSS custom properties (surface, ink, accent, cat-*, semantic, border). All component classes reference tokens, not raw hex.
UX-DR2: MetricCard component — raised surface, `rounded.xl` (20px), single `display`-size number, one `meta` label. Optional ProgressRing at right edge.
UX-DR3: ProgressRing component — 56px diameter, 5px stroke, fill = category color token, track = `border-hairline`. Used for macro rings and completion rates.
UX-DR4: CategoryChip component — pill shape (`rounded.full`), category color at 15% opacity background, full-opacity text. Never truncated; max 2 chips per row.
UX-DR5: EntryRow component — 56px height, `rounded.md`, divider `border-hairline`. Tap → detail. Swipe-left → delete with confirm sheet (destructive actions always confirm).
UX-DR6: HabitRow component — extends EntryRow (64px height). Left: color dot. Centre: name + streak in `meta`. Right: 40×40 check circle. Unchecked = `border-hairline`; checked = habit color fill + white checkmark + tap animation.
UX-DR7: SkeletonRow component — same height as real rows, no spinners on list surfaces. Used during all data-fetch loading states.
UX-DR8: SyncStatusBar component (mobile only) — 3 states: (offline) amber dot + text; (syncing) animated icon + "Syncing…"; (complete) "Synced." auto-dismisses after 3s. Never blocks interaction.
UX-DR9: Quick Capture FAB (mobile) — 56px, accent blue, `rounded.full`, fixed above tab bar. Hidden only during full-screen text editing.
UX-DR10: CaptureSheet (mobile) — bottom sheet 90% height. Note/Dream tab toggle at top. Text area auto-focuses. Voice button on keyboard toolbar. Swipe-down or tap-outside to dismiss.
UX-DR11: BarcodeScanner overlay — full-screen camera. If not found: inline banner (not blocking modal) "Not found. Enter manually?" with "Search instead" text-search fallback.
UX-DR12: HabitHeatmap — 90-day read-only calendar grid. Tapping a cell shows a tooltip: date + "Completed" or "Skipped".
UX-DR13: Graph canvas — D3.js. Tap node → Entry Detail sheet slides in. Pan (drag). Zoom (scroll + modifier on web; pinch on mobile). Filter bar at top (type chips). Up to 500 nodes, no lag.
UX-DR14: Stale-while-revalidate — load from local cache on cold open, refresh in background. Skeleton rows during loading, not spinners.
UX-DR15: Empty state pattern — centered illustration + one-line message + primary CTA. Used for all empty list surfaces.
UX-DR16: Accessibility floor — ≥44pt/48dp tap targets; screen reader labels with role + state on every interactive element; dynamic type scales with OS font size without truncation; Reduce Motion skips animations; focus traversal follows reading order; color is never the sole signal (category dots always paired with text or icon).
UX-DR17: Responsive web layout — 3 breakpoints: <768px (single column, sidebar to icon rail), 768–1100px (icon rail + content), ≥1100px (240px sidebar + content max 860px + optional right panel). Dashboard at ≥1100px: 2-column card grid.
UX-DR18: iOS vs Android platform delta — navigation back (swipe-left-edge vs system back), bottom sheet style (UISheetPresentationController vs Material BottomSheet), tab bar, typography (SF Pro vs Roboto), haptics (Taptic Engine vs vibration), widgets (WidgetKit vs Glance).

UX v2 (mobile, 2026-09-24): `ux-designs/ux-NEXUS-2026-09-24/DESIGN.md` + `EXPERIENCE.md` are the mobile reference. On mobile they supersede UX-DR3 (ring colors), UX-DR4 (category chips — category colors retired), UX-DR8 (SyncStatusBar → per-space sync dot), UX-DR9 (FAB — removed), UX-DR10 (CaptureSheet → Esprit compose field). UX-DR1/2/17 remain web-only references.

---

## FR Coverage Map

FR-1: Epic 2 — Note CRUD API, web notes list, quick capture button, mobile notes list and capture sheet
FR-2: Epic 3 — Whisper transcription pipeline, web voice recorder, mobile voice capture + offline audio queue
FR-3: Epic 2 — Language detection (franc-min) + keyword category tagging in note-service
FR-4: Epic 10 — Mobile home-screen capture widget
FR-5: Epic 4 — Dream API + Prisma model, web dream form, mobile dream entry screen
FR-6: Epic 4 — Dream search endpoint, web dream list search, mobile dreams list
FR-7: Epic 5 — Habit API + Prisma models, web habit list, mobile habitudes tab
FR-8: Epic 5 — HabitLog endpoint, web daily check-in, mobile check circle interaction; Epic 15 — mobile check-in moves to Menu → Organisation → Habitudes
FR-9: Epic 5 — Streak computation in habit-service, web heatmap, mobile habit detail heatmap
FR-10: Epic 6 — Open Food Facts search proxy endpoint, web ingredient search UI
FR-11: Epic 6 — Barcode proxy endpoint, mobile barcode scanner overlay
FR-12: Epic 6 — MealEntry CRUD, web nutrition diary, mobile Santé Hub nutrition tab
FR-13: Epic 6 — WorkoutLog + ExerciseSet CRUD, web workout log *(superseded by Epic 12)*; Epic 12 — Exercise catalog + WorkoutLog/WorkoutExercise/WorkoutSet API, mobile session logging, web workouts
FR-14: Epic 6 — Nutrition targets in User preferences, daily totals vs targets in API and web/mobile UI
FR-15: Epic 7 — Event CRUD API + Prisma model, web calendar monthly view + event form
FR-16: Epic 7 — Web calendar monthly and weekly views
FR-17: Epic 8 — Dashboard summary API calendar section, web and mobile dashboard calendar widget
FR-18: Epic 10 — Mobile home-screen calendar widget
FR-19: Epic 9 — BullMQ embedding worker (Ollama originally), Neo4j node sync, edge computation; Epic 16 — Gemini embeddings + one-off re-embed
FR-20: Epic 9 — Graph nodes API, web D3.js graph view, mobile graph screen
FR-21: Epic 8 — Dashboard summary API (all modules), web and mobile dashboard widgets; Epic 15 — mobile Accueil (calendar, calories, weight, workout progress, watch)
FR-22: Epic 8 — Quick capture button visible from Dashboard without scrolling; Epic 15 — mobile quick capture = widget + Esprit compose field (FR-22 amended)
FR-23: Epic 1 — JWT login/refresh/logout API, web login page + Axios interceptors, mobile login + SecureStore
FR-24: Epic 1 — TOTP 2FA setup and verify endpoints
FR-25: Epic 10 — WatermelonDB offline writes for all 6 entity types
FR-26: Epic 10 — Sync executor + network monitor auto-trigger on reconnect
FR-27: Epic 10 — SyncStatusBar component (3 states), sync badge dot on tab icon; Epic 15 — per-space sync dot replaces SyncStatusBar on mobile
FR-28: Epic 11 — Person API + Prisma model, web PersonForm, mobile person entry screen
FR-29: Epic 11 — Mention API, MentionPicker component (web + mobile), profile mention list
FR-30: Epic 12 — Mobile active session: previous performance, rest timer, stopwatches
FR-31: Epic 12 — Progression endpoint, mobile + web progression charts

---
