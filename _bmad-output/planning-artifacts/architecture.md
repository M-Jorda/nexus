---
stepsCompleted: [1, 2, 3, 4, 5, 6, 7, 8]
inputDocuments:
  - _bmad-output/planning-artifacts/prds/prd-NEXUS-2026-06-18/prd.md
  - _bmad-output/planning-artifacts/prds/prd-NEXUS-2026-06-18/addendum.md
  - _bmad-output/planning-artifacts/ux-designs/ux-NEXUS-2026-06-18/EXPERIENCE.md
  - _bmad-output/planning-artifacts/ux-designs/ux-NEXUS-2026-06-18/DESIGN.md
workflowType: 'architecture'
project_name: 'NEXUS'
user_name: 'Mel'
date: '2026-06-18'
lastStep: 8
status: 'complete'
completedAt: '2026-06-18'
---

# NEXUS — Architecture Decision Document

> Single source of truth for all technical decisions. AI agents implementing NEXUS must refer to this document for every architectural question.

---

## Project Context Analysis

### Requirements Overview

**Functional Requirements — 27 FRs across 9 domains:**

| Domain | FRs | Primary Architectural Weight |
|---|---|---|
| Quick Capture (FR-1–4) | 4 | Voice pipeline, offline audio queue, auto-tagging (language detection + category) |
| Dream Journal (FR-5–6) | 2 | Structured form with custom emotions, full-text + tag search |
| Habit Tracker (FR-7–9) | 3 | Streak computation, 90-day heatmap aggregation |
| Nutrition & Sport (FR-10–14) | 5 | Open Food Facts proxy, barcode scan passthrough, macro aggregation |
| Calendar (FR-15–18) | 4 | Standalone events, mobile widget, offline create |
| Idea Graph (FR-19–20) | 2 | Embedding pipeline → Neo4j edges, D3.js interactive render |
| Dashboard (FR-21–22) | 2 | Cross-module aggregation, stale-while-revalidate |
| Authentication (FR-23–24) | 2 | JWT access/refresh cycle, TOTP 2FA |
| Offline Sync (FR-25–27) | 3 | Operation queue, idempotent batch endpoint, status indicator |

**Non-Functional Requirements — Architectural impact:**

| NFR | Architectural Impact |
|---|---|
| Privacy — local storage | Whisper runs locally; embeddings + chat via the Gemini API (EEA paid-services data terms, not used to improve Google products); Open Food Facts for ingredients (no PII). *(Amended 2026-09-24, sprint-change-proposal-2026-09-24-gemini.md — Ollama originally.)* |
| Performance — sub-second to 3s per FR | Redis caching for session; aggregated dashboard endpoint; TanStack Query stale-while-revalidate on both clients. |
| Security — JWT + TOTP, HTTP on LAN acceptable | Auth middleware on all Fastify routes; TOTP secrets encrypted at rest; Expo SecureStore on mobile. |
| Multilingual — FR/EN/ES + auto-detected content language | Vue i18n (web) + i18n-js/expo-localization (mobile); `franc` for content language detection at save time. |
| Offline durability — no data loss on force-close | WatermelonDB persists to SQLite before sync acknowledgement; audio stored in Expo FileSystem before queue. |
| Accessibility — ≥44pt targets, screen reader labels | Behavioral floor documented in EXPERIENCE.md; enforced in component implementations. |

**Scale & Complexity Assessment:**

- Primary domain: **Full-stack monorepo** — 3 runtimes (API, Web SPA, Mobile RN/Expo)
- Complexity level: **High** — 3 databases, AI/ML pipeline, offline-first mobile, 9 functional modules
- Single-user — no multi-tenancy; all services co-located on one PC
- Estimated major architectural components: 12 (Auth, Notes, Dreams, Habits, Nutrition, Workouts, Calendar, Graph, Dashboard, Sync, AI/STT Pipeline, Infrastructure)

### Technical Constraints & Dependencies

| Constraint | Source | Implication |
|---|---|---|
| Self-hosted on a single PC | Vision | Docker Compose is the deployment ceiling; all services share one machine's resources |
| Core stack pre-decided | Addendum | Node.js/Fastify/Prisma/PostgreSQL/Neo4j/Redis/Vue 3/React Native+Expo — no re-selection |
| Offline-first mobile | FR-25/26 | WatermelonDB for local structured storage (selected — see §Decisions) |
| Mobile → PC discovery via manual IP (A-7) | Addendum | API base URL is a user-configurable setting in the mobile app; no mDNS |
| HTTP on LAN acceptable (A-8) | PRD NFRs | Nginx serves HTTP; JWT still required on every request |
| Open Food Facts — outbound call (A-6) | Addendum | Must be proxied through the API to avoid CORS on web; no API key required |
| Ollama + Whisper local | Addendum | Background job system required; neither can block request handlers |
| Single `packages/types` contract | Addendum | API request/response shapes are defined once and imported by all three apps |

### Cross-Cutting Concerns

1. **Offline sync** — Most complex concern. Every create/update/delete on mobile must be queued, deduplicated, and batch-pushed to the PC API when reconnected. Touches every domain model.
2. **Background job system** — Two async pipelines: (a) Whisper transcription of queued audio after sync; (b) embedding generation + Neo4j graph sync after Note/Dream save. Implemented with BullMQ (Redis-backed).
3. **Multi-database coordination** — PostgreSQL owns structured data; Neo4j owns graph topology; Redis owns session/queue state. Writes to Notes/Dreams trigger BullMQ jobs that eventually write to Neo4j.
4. **Auth middleware** — JWT validation must cover all 30+ routes including the batch sync endpoint; mobile must handle silent token refresh when reconnecting after offline periods.
5. **Dashboard aggregation** — Single `GET /api/v1/dashboard/summary` queries across all modules; stale-while-revalidate on both clients prevents blocking on slow aggregation.
6. **i18n / content language** — UI language is session-configurable; entry content language is detected by `franc` and stored as metadata at save time.

---

## Starter Template Evaluation

### Primary Technology Domain

Full-stack monorepo — no single opinionated starter covers all three apps (Fastify API + Vue SPA + Expo mobile). The project is bootstrapped from first principles using **pnpm workspaces**.

### Rationale for Monorepo-First Approach

The stack is entirely pre-decided (addendum). Opinionated starters (T3, RedwoodJS, Blitz) impose their own framework choices that conflict with the selected stack. Instead, each app is scaffolded individually within the pnpm workspace:

### Initialization Commands (first implementation story)

```bash
# 1 — Monorepo root
pnpm init
# add pnpm-workspace.yaml (see §Project Structure)

# 2 — API (Fastify)
mkdir -p apps/api
cd apps/api && pnpm init
pnpm add fastify @fastify/jwt @fastify/cookie fastify-plugin
pnpm add prisma @prisma/client zod bullmq ioredis neo4j-driver multer franc-min speakeasy qrcode
pnpm add -D typescript @types/node tsx vitest

# 3 — Web (Vue 3 + Vite)
pnpm create vite@latest apps/web -- --template vue-ts
cd apps/web
pnpm add @tanstack/vue-query pinia vue-router axios vue-i18n d3 chart.js

# 4 — Mobile (Expo)
npx create-expo-app@latest apps/mobile --template blank-typescript
cd apps/mobile
pnpm add @tanstack/react-query zustand axios expo-secure-store expo-file-system
pnpm add @nozbe/watermelondb @nozbe/with-observables

# 5 — Shared types
mkdir -p packages/types/src
cd packages/types && pnpm init
```

### Architectural Decisions Provided by Bootstrap

| Area | Decision |
|---|---|
| Package manager | pnpm (disk-efficient, native workspace hoisting) |
| TypeScript | Strict mode throughout; `tsconfig.base.json` at root extended by each app |
| Linting | ESLint flat config (`eslint.config.js`) at root; Prettier for formatting |
| Commit convention | Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`) — already in addendum |
| Build tooling — Web | Vite (already in addendum) |
| Build tooling — API | `tsx` for dev (ts-node alternative), `tsc` for production build |
| Build tooling — Mobile | Expo Metro bundler |

---

## Core Architectural Decisions

### Decision Priority Analysis

**Critical Decisions (block implementation):**
- Mobile offline database (WatermelonDB)
- Background job system (BullMQ)
- Sync protocol (operation-log batch endpoint)
- Whisper integration strategy (Docker sidecar)
- Neo4j ↔ PostgreSQL consistency model (event-driven via BullMQ)

**Important Decisions (shape architecture significantly):**
- Token handling during long offline periods (Expo SecureStore + silent refresh on reconnect)
- Dashboard aggregation strategy (single summary endpoint, no caching in V1)
- Language detection library (`franc-min`)
- Category tagging strategy (rule-based in V1)
- API proxy for Open Food Facts (backend-only, no client-side calls)

**Deferred Decisions (post-MVP):**
- pgvector extension for embedding storage (V1 uses JSON array on `Note.embedding`)
- mDNS backend discovery (V1.5)
- Turborepo for build orchestration (add when build times become a problem)

---

### Data Architecture

#### Primary Database — PostgreSQL (via Prisma)

All structured domain data. Prisma schema owns the source of truth for the relational model.

**Key schema decisions:**
- All IDs: UUID v4 (`@default(uuid())`) — mobile generates IDs client-side for offline support; server accepts pre-assigned IDs on sync
- Timestamps: `createdAt DateTime @default(now())`, `updatedAt DateTime @updatedAt` — UTC
- Embedding storage: `Note.embedding Float[]` and `Dream.embedding Float[]` — JSON array of floats (nomic-embed-text output = 768 dimensions). Stored as Prisma `Float[]` backed by PostgreSQL `float8[]`.
- Soft delete: not implemented in V1 — hard delete only (PRD FR-1 specifies immediate removal)

**Prisma schema models (canonical names):**
`User`, `Note`, `Dream`, `Habit`, `HabitLog`, `NutritionLog`, `MealEntry`, `Exercise`, `WorkoutLog`, `WorkoutExercise`, `WorkoutSet`, `Event`, `Person`, `Mention`, `SyncOperation` (audit log of processed syncs). `ExerciseSet` was replaced by `Exercise` + `WorkoutExercise` + `WorkoutSet` in Epic 12 (see "Training domain" below).

#### Training domain (Epic 12 — sprint-change-proposal-2026-09-23.md)

```
Exercise
├── id, userId, name, nameKey              // @@unique([userId, nameKey]) — nameKey = NFC + lower-case name
├── trackingType  WEIGHT_REPS | BODYWEIGHT_REPS | DURATION | DISTANCE
├── restSeconds Int?                       // default rest timer for this exercise
├── isSeeded Boolean, archivedAt DateTime?
└── createdAt, updatedAt

WorkoutLog
├── id, userId, date, name
├── startedAt DateTime?, endedAt DateTime? // session stopwatch; duration = endedAt − startedAt
├── note String?, perceivedEffort Int?     // 1–10
└── createdAt, updatedAt

WorkoutExercise
├── id, workoutLogId (onDelete: Cascade), exerciseId (onDelete: NoAction), position Int
├── note String?
└── createdAt, updatedAt

WorkoutSet
├── id, workoutExerciseId (onDelete: Cascade), position Int
├── reps Int?, weightKg Float?             // BODYWEIGHT_REPS: positive = added load, negative = assistance
├── durationSec Int?, distanceM Float?, elevationM Float?
├── rpe Int?                               // optional, 1–10
├── completedAt DateTime?                  // null = planned (repeated session), not performed
└── createdAt, updatedAt
```

- **Catalog = per-user rows**, not global rows with a NULL userId: keeps the unique constraint simple and lets Mel rename/archive seeded entries. Name uniqueness is case- and Unicode-insensitive, enforced by the DB on `nameKey` (not by a racy pre-check). The seed list lives in `apps/api/src/lib/exercise-catalog.ts` and is inserted lazily with `createMany({ skipDuplicates: true })` the first time the catalog is read, only if the user has no `isSeeded` row yet (renamed/archived seeded rows are never re-created).
- **`WorkoutExercise.exercise` is `onDelete: NoAction`, not `Restrict`:** deleting a User cascades to both its Exercises and its WorkoutLogs; RESTRICT is checked per row immediately and could abort that cascade, NO ACTION is checked at end of statement.
- **Concurrency:** a workout write takes `FOR SHARE` on the exercises it references and `exercise-service.ts::update` takes `FOR UPDATE`, so a trackingType change can't interleave with sets being validated against the old type. Every workout update issues a real UPDATE (forced `updatedAt`), which row-locks the WorkoutLog so concurrent tree replacements serialize.
- **Only completed sets** (`completedAt != null`) count for previous performance, progression, and the dashboard.
- **Progression metrics** (`GET /exercises/:id/progress`): Epley e1RM `weight × (1 + reps / 30)` for WEIGHT_REPS; max reps (ties -> heavier added load, kept in `bestSet`) for BODYWEIGHT_REPS; max `durationSec` for DURATION; best pace `durationSec / (distanceM / 1000)` in s/km (lower is better) for DISTANCE. Epley reps are capped at 12, a 1-rep set is its own 1RM, and 0-rep / load-less / non-positive-duration sets are ignored (`apps/api/src/lib/progression.ts`).
- **Writes from web** use the existing full-tree `PUT /workouts/:id` + `expectedUpdatedAt` compare-and-swap; **writes from mobile** go through fine-grained sync entities (below).

#### Graph Database — Neo4j

Graph topology only. Neo4j does **not** store full entry content — only node metadata and edges.

- Node properties: `{ id: UUID, type: 'note'|'dream', userId: UUID, label: string, createdAt: ISO8601 }`
- Edge type: `SIMILAR_TO { score: Float, computedAt: ISO8601 }`
- Consistency: Neo4j nodes are created/updated via BullMQ `sync-graph-node` job after PostgreSQL write. If the job fails, it retries (BullMQ exponential backoff). Eventual consistency is acceptable for the Idea Graph.
- Delete propagation: when a Note/Dream is deleted from PostgreSQL, a `delete-graph-node` job removes the Neo4j node and all its edges.

#### Cache — Redis

Three uses:
1. **BullMQ job queues** — `embedding-queue`, `transcription-queue`, `graph-queue`
2. **Refresh token store** — `refresh:{userId}` → token hash; TTL = 7 days; invalidated on logout
3. **Rate limiting** — Fastify rate-limit plugin; 100 req/min per IP on public routes

#### Mobile Local Database — WatermelonDB

**Decision:** WatermelonDB (SQLite-backed, designed for offline-first React Native sync).

**Rationale:** WatermelonDB has built-in sync protocol primitives (push/pull change sets), lazy-loaded observables for React, and a migration system. MMKV is too simple for relational entity storage. Expo SQLite requires a custom sync layer. WatermelonDB's `synchronize()` adapter is the closest to NEXUS's `POST /sync` pattern.

WatermelonDB models mirror the PostgreSQL schema for the mobile-relevant entities: `NoteModel`, `DreamModel`, `HabitLogModel`, `MealEntryModel`, `EventModel`, `PersonModel`, `MentionModel`, and (Epic 12, schema v5 — replaces `ExerciseSetModel`) `ExerciseModel`, `WorkoutLogModel`, `WorkoutExerciseModel`, `WorkoutSetModel`. Training data is read local-first on mobile (hydrated from the API when online) so previous performance works offline at the gym.

The `pending_sync` flag is implicit in WatermelonDB's change-tracking; the sync executor reads `unsyncedChanges()` to build the operation batch.

---

### Authentication & Security

**JWT strategy (already in PRD, confirmed here):**
- Access token: 15-minute expiry, signed with `NEXUS_JWT_SECRET`, payload `{ sub: userId, type: 'access' }`
- Refresh token: 7-day expiry, stored as an httpOnly cookie on web; stored in Expo SecureStore on mobile. Hash stored in Redis for invalidation.
- Silent refresh: Axios interceptor on both clients catches 401, calls `POST /api/v1/auth/refresh`, retries the original request once.

**Long offline token handling (mobile):**
If the refresh token expires during a long offline period (>7 days), the mobile app detects 401 on the sync attempt and redirects to the login screen. Offline-created entries are not lost — they remain in WatermelonDB pending sync after re-authentication.

**TOTP 2FA:**
- Library: `speakeasy` (TOTP generation) + `qrcode` (QR code for setup)
- Secret stored encrypted in `User.totpSecret` (AES-256-GCM, key = `NEXUS_TOTP_ENCRYPTION_KEY`)
- 2FA is optional; if enabled, login flow requires TOTP code after password validation

**Security middleware (Fastify):**
- `auth` plugin: `fastify-jwt` for token verification, registered as a `preHandler` hook on all protected routes
- `rate-limit` plugin: applied to auth routes (stricter: 10 req/min) and all API routes (100 req/min)
- CORS: restricted to `http://localhost:5173` (web dev) and the mobile app origin

---

### API & Communication Patterns

**Pattern:** REST (already decided). API versioned at `/api/v1/`.

**Response envelope (mandatory for all routes):**
```typescript
// Success
{ "data": T, "error": null }

// Error
{ "data": null, "error": { "code": "ERROR_CODE", "message": "Human-readable message", "statusCode": number } }
```

Error codes are `SCREAMING_SNAKE_CASE` strings. Examples: `INVALID_CREDENTIALS`, `TOKEN_EXPIRED`, `NOTE_NOT_FOUND`, `SYNC_CONFLICT`, `BARCODE_NOT_FOUND`, `TRANSCRIPTION_QUEUED`.

**Sync endpoint — batch operation protocol:**

`POST /api/v1/sync` receives a batch payload:
```typescript
interface SyncRequest {
  operations: SyncOperation[]
}

interface SyncOperation {
  idempotencyKey: string           // UUID v4 — client-generated, prevents duplicate processing
  operationType: 'create' | 'update' | 'delete'
  entityType: 'note' | 'dream' | 'habit_log' | 'meal_entry' | 'event' | 'person' | 'mention'
            | 'exercise' | 'workout_log' | 'workout_exercise' | 'workout_set'  // Epic 12 — replaces 'exercise_set'
  entityId: string                 // UUID v4 — client-generated for creates
  payload: Record<string, unknown> // Entity fields
  clientTimestamp: string          // ISO 8601 UTC — used for conflict resolution (last-write-wins)
}

interface SyncResponse {
  results: Array<{ idempotencyKey: string; success: boolean; error?: string }>
  processedAt: string              // Server ISO 8601 UTC timestamp
}
```

The server checks `idempotencyKey` against the `SyncOperation` audit table before processing each operation. Already-processed keys are returned as `success: true` (idempotent).

Training entities within one batch are applied parent-first (`exercise` → `workout_log` → `workout_exercise` → `workout_set`) so a session created entirely offline syncs in a single pass. Ownership of `workout_exercise` / `workout_set` is checked by walking up to the owning `WorkoutLog.userId` (they carry no `userId` of their own).

Training sync contract (Story 12.3, `apps/api/src/services/training-sync.ts`, `apps/mobile/src/offline/training-sync-plan.ts`):
- **Idempotency key = a fresh random `sync_key` per local change** (not the record id): training rows are edited after a first sync, and a reused key would be answered from the ledger without applying the edit. Upserts are sent as `create`, deletions as real `delete` operations (local tombstones, destroyed once acknowledged).
- **Recorded failures are replayed for training entities only** (a child synced before its parent gets `PARENT_NOT_FOUND`, retried under the same key); legacy entity types still answer from the ledger (their handlers have non-transactional side effects).
- **Server-side deletions win over offline edits:** every training row deleted server-side (web DELETE, a web full-tree PUT dropping it, a sync delete) is recorded in `TrainingTombstone`; a pending upsert of it gets `ENTITY_DELETED`, of a child `PARENT_DELETED`, and the phone drops those rows.
- **The web full-tree `PUT /workouts/:id` keeps row ids** the client sends (unknown id → created under it, missing → deleted + tombstoned; another workout's or a tombstoned id → `400 INVALID_TREE_ID`), so web saves don't invalidate the phone's pending edits.
- An offline exercise whose name clashes server-side is kept as "Name (2)" rather than rejected (a rejection would strand the whole session).
- The phone pushes then pulls (`training-hydration.ts`: `GET /exercises?includeArchived=true` + `GET /workouts` applied in one writer transaction, never overwriting pending rows, never pruning exercises); `runSync` is a no-op while the PC is unreachable.

**Dashboard aggregation:**
`GET /api/v1/dashboard/summary` — a single endpoint that queries all modules in parallel (Promise.all) and returns:
```typescript
{
  habits: { pending: Habit[]; completedToday: number; totalToday: number }
  events: { today: Event[]; upcoming: Event[] }
  notes: { recent: Note[] }
  nutrition: { totalCalories: number; targets: NutritionTargets; macros: MacroTotals }
  streaks: { active: Array<{ habit: Habit; streak: number }> }
  workouts: { today: Array<{ id: string; name: string; exerciseCount: number; completedSetCount: number }> }  // Epic 12
}
```

No caching in V1 — single user, fast local network. TanStack Query `staleTime: 30_000` on both clients.

**Open Food Facts proxy:**
`GET /api/v1/nutrition/search?q=` and `GET /api/v1/nutrition/barcode/:code` forward to the Open Food Facts API from the server side. Never called directly from web or mobile (avoids CORS, centralises the external dependency).

**Real-time / polling strategy:**
No WebSocket in V1. TanStack Query handles refresh:
- Web: `refetchInterval: false` (manual refetch on user action); stale-while-revalidate via `staleTime`
- Mobile: same; sync status is tracked in Zustand UI store, not polled

---

### Frontend Architecture — Web (Vue.js 3)

**State management split:**
- **Server state** (remote data): TanStack Query via `@tanstack/vue-query` — queries, mutations, caching, background refetch
- **Client/UI state** (sidebar collapse, active modal, locale): Pinia stores — `auth.store.ts` (token + user), `ui.store.ts` (sidebar, locale)
- Domain stores (notes, habits, etc.) in Pinia are **not** used for caching server data — TanStack Query owns that. Pinia stores hold only derived UI state that doesn't belong in a query cache.

**Axios instance (`src/api/client.ts`):**
- Base URL: `http://localhost:3001/api/v1` (configurable via `VITE_API_BASE_URL`)
- Request interceptor: attaches `Authorization: Bearer <accessToken>` from Pinia auth store
- Response interceptor: on 401, calls refresh endpoint, updates token, retries once; on second 401, redirects to `/login`

**Routing:** Vue Router in history mode. All routes except `/login` are guarded by `requiresAuth` navigation guard that checks Pinia auth store.

**D3.js Idea Graph (`IdeaGraph.vue`):**
D3 manages its own DOM within an SVG mounted in the Vue component. Vue is responsible only for fetching graph data and passing it as props. D3 handles pan, zoom, node rendering, and click events. The component emits a `node-click` event with the `nodeId` for Vue to handle navigation.

**Design tokens in Tailwind (`tailwind.config.ts`):**
All `DESIGN.md` color tokens (surface, ink, accent, category palette, semantic) are registered as Tailwind CSS custom properties so that component classes reference tokens, not raw hex values. Example: `bg-surface-raised`, `text-ink-secondary`, `bg-cat-habits`.
The web keeps the 2026-06-18 identity until its own redesign; mobile follows ux-NEXUS-2026-09-24 (DESIGN.md v2).

---

### Frontend Architecture — Mobile (React Native + Expo)

**State management split:**
- **Offline/persistent state**: WatermelonDB (SQLite) — all domain entities
- **Server state** (when connected): TanStack Query via `@tanstack/react-query` — same pattern as web
- **UI/session state**: Zustand — `auth.store.ts` (tokens, user), `ui.store.ts` (sync status, locale, PC base URL setting)

**Network monitor (`offline/network-monitor.ts`):**
Uses `@react-native-community/netinfo`. On state change to `isConnected: true`, triggers the sync executor. The sync executor first silently refreshes the access token if needed, then calls `POST /api/v1/sync` with all pending WatermelonDB changes.

**Expo SecureStore:** refresh token stored under key `nexus_refresh_token`. Access token stored in Zustand memory (not persisted — re-acquired from refresh token on app cold start).

**Home-screen widgets (`src/widgets/`):**
Built with Expo's widget extension API (WidgetKit on iOS, Glance on Android). Capture widget creates a draft entry in WatermelonDB; calendar widget reads today's events from WatermelonDB. Both work fully offline.

**Theme & navigation (v2, 2026-09-24 — sprint-change-proposal-2026-09-24.md, Epic 15):**
- *Theme* (source of truth: `ux-designs/ux-NEXUS-2026-09-24/DESIGN.md`): `src/theme/tokens.ts` mirrors DESIGN.md v2 — dark set (default) + light set, single accent `#FF6B1A` with on-accent `#121316`, accent-text `#B8440A` in light, series-1…5, ok, alert. The per-module `cat*` colors are removed (DL-V2-25).
- A `ThemeProvider` (React context) resolves the scheme from the appearance preference `'dark' | 'light' | 'system'` (default `'dark'`), stored in WatermelonDB `localStorage` like the other local prefs (`training-prefs.ts`, `health-sync.ts`). `useTheme()` keeps its signature and reads the context — call sites unchanged.
- Platform system font, no bundled font (DL-V2-26). Icons: one outline icon library over the existing `react-native-svg` (e.g. `lucide-react-native`; pure JS, no native build).
- *Navigation* (expo-router): `app/(tabs)/` = `index` (Accueil) · `sante` · `sport` · `esprit` · `menu`. `capture.tsx` and `habits.tsx` leave the tab bar; Habitudes, Calendrier, Personnes, Profil, Réglages are stack screens reached from Menu. Spaces show sub-tabs as a segmented control (Santé: Nutrition · Poids; Sport: Séances · Progression; Esprit: Notes · Rêves · Graphe · Recherche).
- `SyncStatusBar` and the tab badge are replaced by a `SyncDot` in every space header, fed by the existing `sync.store` (synced / syncing / offline).
- *Workout-progress series* (Accueil Séances tile + Sport "Volume par séance"): computed client-side from local WatermelonDB workouts (offline-first) — per routine (workout name), per session: volume (Σ kg × reps of completed sets), average estimated 1RM (Epley, same formula as the API progression endpoint), % change vs. the routine's first session. Pure function in `src/lib/`. No API change.

---

### Infrastructure & Deployment

**Docker Compose services (`infrastructure/docker-compose.yml`):**

| Service | Image | Port | Role |
|---|---|---|---|
| `postgres` | `postgres:16-alpine` | 5432 | Primary relational database |
| `neo4j` | `neo4j:5` | 7474, 7687 | Graph database |
| `redis` | `redis:7-alpine` | 6379 | BullMQ queues + session cache |
| `whisper` | `onerahmet/openai-whisper-asr-webservice:latest` | 9000 | Local STT HTTP service |
| `api` | Custom Dockerfile | 3001 | Fastify API + BullMQ workers |
| `web` | Custom Dockerfile | 80 | Nginx serving built Vue SPA |
| `nginx` | `nginx:alpine` | 80 | Reverse proxy (routes `/api` → `api:3001`, `/` → `web:80`) |

**Whisper integration:**
The Whisper Docker container exposes an HTTP endpoint (`POST /asr`). The BullMQ `transcription-worker.ts` calls this endpoint with the audio file (retrieved from disk/Expo FileSystem path received via sync). The response (transcribed text) is written back to PostgreSQL `Note.content` and triggers a WatermelonDB-side update on next sync.

**PM2:** used for running the Fastify API process outside of Docker in development (hot reload via `tsx --watch`). In production, Docker Compose manages process restart.

**Environment variables (`.env.example`):**
All prefixed `NEXUS_`:
```
NEXUS_DATABASE_URL=postgresql://...
NEXUS_NEO4J_URI=bolt://localhost:7687
NEXUS_NEO4J_USER=neo4j
NEXUS_NEO4J_PASSWORD=...
NEXUS_REDIS_URL=redis://localhost:6379
NEXUS_JWT_SECRET=...
NEXUS_JWT_REFRESH_SECRET=...
NEXUS_TOTP_ENCRYPTION_KEY=...
NEXUS_GEMINI_API_KEY=...                         # secret, only in .env (Epic 16)
NEXUS_GEMINI_CHAT_MODEL=gemini-3.5-flash-lite
NEXUS_GEMINI_EMBEDDING_MODEL=gemini-embedding-2
NEXUS_GEMINI_EMBEDDING_DIMS=768
NEXUS_WHISPER_BASE_URL=http://localhost:9000
NEXUS_OPEN_FOOD_FACTS_BASE_URL=https://world.openfoodfacts.org
```

---

## Implementation Patterns & Consistency Rules

### Critical Conflict Points Identified

9 areas where AI agents could make inconsistent choices if not specified here.

---

### Naming Patterns

**Database (Prisma schema) — model names: PascalCase singular:**
```
User, Note, Dream, Habit, HabitLog, NutritionLog, MealEntry, Exercise, WorkoutLog, WorkoutExercise, WorkoutSet, Event, Person, Mention, SyncOperation
```

**Database columns: snake_case** (Prisma maps to camelCase in TypeScript automatically):
```
user_id, created_at, updated_at, client_timestamp, idempotency_key, pending_sync
```

**API JSON fields: camelCase** (Prisma's default serialization):
```json
{ "userId": "...", "createdAt": "...", "clientTimestamp": "..." }
```

**API routes: /api/v1/ + plural kebab-case nouns:**
```
/api/v1/notes          /api/v1/habit-logs     /api/v1/meal-entries
/api/v1/dreams         /api/v1/nutrition-logs /api/v1/exercises
/api/v1/habits         /api/v1/workouts       /api/v1/events
/api/v1/auth/login     /api/v1/dashboard/summary
/api/v1/sync           /api/v1/ai/transcribe  /api/v1/graph/nodes
```

**TypeScript code:**
- Variables, function names, object properties: `camelCase`
- Classes, interfaces, types, enum names: `PascalCase`
- Enum values: `SCREAMING_SNAKE_CASE`
- Constants: `SCREAMING_SNAKE_CASE`

**Files and directories: kebab-case for all files:**
```
note-service.ts     habit-log-model.ts    sync-executor.ts
```
Exception — Vue components: `PascalCase.vue` (`NoteRow.vue`, `HabitHeatmap.vue`).
Exception — React Native components: `PascalCase.tsx` (`HabitRow.tsx`, `CaptureSheet.tsx`).

**BullMQ queue and job names: kebab-case strings:**
```
'embedding-queue'       job: 'generate-embeddings'
'transcription-queue'   job: 'transcribe-audio'
'graph-queue'           jobs: 'sync-graph-node', 'delete-graph-node', 'compute-graph-edges'
```

**Env vars: NEXUS_ prefix + SCREAMING_SNAKE_CASE** (already in addendum — enforced here).

---

### Structure Patterns

**Test co-location:**
Unit tests live next to the source file they test:
```
note-service.ts
note-service.test.ts
```

Integration tests live in `tests/integration/` within each app. E2E tests (mobile) live in `apps/mobile/tests/e2e/`.

**Service layer pattern (API):**
Routes are thin — they validate input (Zod), call one service method, return the envelope. Business logic lives in services. Services call Prisma, Neo4j, or Redis directly — no repository abstraction layer in V1.

```typescript
// Route — thin
fastify.post('/notes', { preHandler: [fastify.authenticate] }, async (req, reply) => {
  const body = createNoteSchema.parse(req.body)
  const note = await noteService.create(req.user.sub, body)
  return reply.send({ data: note, error: null })
})

// Service — owns logic
async function create(userId: string, body: CreateNoteInput): Promise<Note> {
  const note = await prisma.note.create({ data: { ...body, userId } })
  await embeddingQueue.add('generate-embeddings', { noteId: note.id })
  return note
}
```

**Composables (web) and hooks (mobile) are the only way to access server data from components:**
Components never import the Axios client directly. All server interactions go through composables/hooks that wrap TanStack Query.

---

### Format Patterns

**API response envelope — enforced by the Fastify error handler plugin:**
```typescript
// packages/types/src/api.ts
export type ApiResponse<T> = { data: T; error: null } | { data: null; error: ApiError }
export interface ApiError { code: string; message: string; statusCode: number }
```

Every Fastify route returns `reply.send({ data: result, error: null })`.
The error handler plugin catches all thrown errors and formats them as `{ data: null, error: { code, message, statusCode } }`.

**Date/time: ISO 8601 UTC strings in all API payloads:**
```json
"createdAt": "2026-06-18T14:30:00.000Z"
```
Display formatting (locale-specific) is always client-side — never in the API response.

**Boolean fields: true/false** (not 1/0, not "yes"/"no").

**UUID generation:** `crypto.randomUUID()` everywhere (Node.js built-in, no external package).

**Null vs undefined:** API payloads use `null` for absent optional fields, never `undefined`. TypeScript types should model this with `field: string | null` not `field?: string`.

---

### Communication Patterns

**BullMQ job payloads — typed interfaces in `packages/types/src/jobs.ts`:**
```typescript
export interface GenerateEmbeddingsJob { entityType: 'note' | 'dream'; entityId: string }
export interface TranscribeAudioJob { noteId: string; audioPath: string; userId: string }
export interface SyncGraphNodeJob { entityType: 'note' | 'dream'; entityId: string; operation: 'upsert' | 'delete' }
export interface ComputeGraphEdgesJob { entityType: 'note' | 'dream'; entityId: string }
```

Workers must validate job data against these types before processing.

**State management — no cross-store dependencies:**
Pinia stores (web) and Zustand stores (mobile) must not import from each other. Composables/hooks orchestrate between stores when needed.

**TanStack Query keys — domain-prefixed tuple arrays:**
```typescript
['notes', 'list']
['notes', 'detail', noteId]
['habits', 'list']
['dashboard', 'summary']
['graph', 'nodes']
```

Invalidation after mutations must use the same key structure.

---

### Process Patterns

**Error handling — three levels:**

1. **Validation errors** (Zod): Fastify catches Zod parse errors and formats as `{ code: 'VALIDATION_ERROR', statusCode: 400, message: ... }`. Routes do not try/catch Zod.
2. **Business errors** (expected failures): Services throw a typed `NexusError` class with `{ code, statusCode }`. The Fastify error handler plugin catches and formats.
3. **Unexpected errors**: Caught by the error handler plugin, logged with `fastify.log.error`, returned as `{ code: 'INTERNAL_ERROR', statusCode: 500 }` — no stack traces in the response body.

```typescript
// apps/api/src/lib/nexus-error.ts
export class NexusError extends Error {
  constructor(public code: string, public statusCode: number, message: string) {
    super(message)
  }
}
```

**Loading states — skeleton rows, not spinners:**
Per EXPERIENCE.md: all list surfaces show skeleton rows during data fetches. Components should check `isLoading` (TanStack Query) and render `<SkeletonRow />` components. No spinners on list surfaces.

**Offline operation errors (mobile):**
Sync failures are silently retried on the next reconnect. The sync status bar shows error state only if all retry attempts for a batch fail. Individual entry-level sync errors are logged to the WatermelonDB `SyncOperation` model for inspection in the sync detail sheet, not surfaced as alerts.

**Destructive actions — always confirm:**
Per EXPERIENCE.md: swipe-left on entry rows shows a confirm sheet before delete. Delete mutations are called only after confirmation. API-level, deletes are irreversible hard deletes.

---

### Enforcement Guidelines

**All AI agents MUST:**
- Follow the API response envelope `{ data, error }` on every route — no bare returns
- Use the `NexusError` class for business errors — never throw raw `Error` objects with status codes
- Generate UUIDs with `crypto.randomUUID()` — never nanoid, uuid package, or custom generators
- Reference `packages/types` for all shared types — never redeclare entity shapes in app code
- Use kebab-case for all file names (except Vue/RN component files)
- Store dates as UTC ISO strings — never Unix timestamps or locale strings in the database or API
- Queue BullMQ jobs (embedding, graph, transcription) after writes — never process inline in request handlers
- Never call Open Food Facts from the web or mobile client — always proxy through the API

**Anti-patterns to avoid:**
- Repository pattern (adds indirection with no benefit in a single-user V1) — services call Prisma directly
- WebSocket or SSE (not in scope for V1 — polling via TanStack Query is sufficient)
- Global loading state (use TanStack Query's per-query `isLoading`) 
- Storing access tokens in localStorage (web: in-memory via Pinia; mobile: Zustand memory + SecureStore for refresh token only)
- Calling Gemini from route handlers (always via BullMQ workers)
- Adding columns to the phone's offline Event table for server-side notions: the Event kind (interview/correction, Epic 18) is inferred by rules at read time; only Mel's corrections are stored, server-side (`EventMeta`)
- Letting a Gemini quota (free tier flash-lite: 15 RPM / 250k TPM / 500 RPD, shared by transcription, sort and chat; embeddings have their own model quota) drop work: transcription falls back to Whisper, the sort and transcription workers are rate-limited (6/min each), the sort retries with 30 s → 8 min backoff, and an hourly catch-up (`maintenance-queue`, `services/catch-up-service.ts`) re-queues notes left unsorted or unembedded
- Integration tests on the live Redis database: tests use Redis db 1 (`tests/load-real-env.ts`), the running api's BullMQ workers db 0 — otherwise live workers consume test jobs and tests drain live queues

---

## Project Structure & Boundaries

### Complete Project Directory Structure

```
nexus/
├── package.json                        # pnpm workspace root
├── pnpm-workspace.yaml                 # packages: ['apps/*', 'packages/*']
├── .nvmrc                              # Node.js LTS version pin (e.g. 20)
├── tsconfig.base.json                  # Shared strict TS config (extended by all apps)
├── eslint.config.js                    # Shared ESLint flat config
├── .prettierrc                         # Shared Prettier config
├── .env.example                        # All NEXUS_ vars with descriptions
├── .gitignore
│
├── packages/
│   └── types/                          # Shared TypeScript types (imported by all 3 apps)
│       ├── package.json                # name: "@nexus/types"
│       ├── tsconfig.json
│       └── src/
│           ├── index.ts                # Re-exports everything
│           ├── entities.ts             # Note, Dream, Habit, HabitLog, Event, etc.
│           ├── api.ts                  # ApiResponse<T>, ApiError, all request/response DTOs
│           ├── sync.ts                 # SyncOperation, SyncRequest, SyncResponse
│           ├── jobs.ts                 # BullMQ job payload types
│           └── enums.ts                # EntityType, OperationType, MealType, Frequency, etc.
│
├── apps/
│   │
│   ├── api/                            # Backend — Fastify + BullMQ
│   │   ├── package.json
│   │   ├── tsconfig.json               # extends ../../tsconfig.base.json
│   │   ├── Dockerfile
│   │   ├── prisma/
│   │   │   ├── schema.prisma           # Single schema — all models
│   │   │   └── migrations/             # Prisma migration files
│   │   ├── src/
│   │   │   ├── main.ts                 # Entry point: build app, start server
│   │   │   ├── app.ts                  # App factory: register all plugins + routes
│   │   │   ├── config/
│   │   │   │   └── env.ts              # Zod-validated env; exported as typed `config` object
│   │   │   ├── plugins/
│   │   │   │   ├── auth.ts             # fastify-jwt + authenticate decorator
│   │   │   │   ├── prisma.ts           # PrismaClient singleton, registered on fastify
│   │   │   │   ├── redis.ts            # ioredis client, registered on fastify
│   │   │   │   ├── neo4j.ts            # neo4j-driver session factory, registered on fastify
│   │   │   │   └── error-handler.ts    # Catches NexusError + ZodError, returns envelope
│   │   │   ├── routes/
│   │   │   │   ├── auth/
│   │   │   │   │   ├── index.ts        # Registers sub-routes + prefix /auth
│   │   │   │   │   ├── login.ts        # POST /auth/login
│   │   │   │   │   ├── refresh.ts      # POST /auth/refresh
│   │   │   │   │   ├── logout.ts       # POST /auth/logout
│   │   │   │   │   ├── totp-setup.ts   # POST /auth/2fa/setup
│   │   │   │   │   └── totp-verify.ts  # POST /auth/2fa/verify
│   │   │   │   ├── notes/
│   │   │   │   │   ├── index.ts        # Registers sub-routes + prefix /notes
│   │   │   │   │   ├── list.ts         # GET /notes
│   │   │   │   │   ├── create.ts       # POST /notes
│   │   │   │   │   ├── get.ts          # GET /notes/:id
│   │   │   │   │   ├── update.ts       # PUT /notes/:id
│   │   │   │   │   └── delete.ts       # DELETE /notes/:id
│   │   │   │   ├── dreams/             # Same pattern as notes/
│   │   │   │   ├── habits/
│   │   │   │   │   ├── index.ts
│   │   │   │   │   ├── list.ts
│   │   │   │   │   ├── create.ts
│   │   │   │   │   ├── update.ts
│   │   │   │   │   └── log.ts          # POST /habits/:id/log
│   │   │   │   ├── nutrition/
│   │   │   │   │   ├── index.ts
│   │   │   │   │   ├── logs.ts         # GET /nutrition/logs
│   │   │   │   │   ├── entries.ts      # POST + DELETE /nutrition/entries[/:id]
│   │   │   │   │   ├── search.ts       # GET /nutrition/search?q=
│   │   │   │   │   └── barcode.ts      # GET /nutrition/barcode/:code
│   │   │   │   ├── workouts/
│   │   │   │   │   ├── index.ts
│   │   │   │   │   ├── list.ts
│   │   │   │   │   ├── create.ts
│   │   │   │   │   └── update.ts
│   │   │   │   ├── events/
│   │   │   │   │   ├── index.ts
│   │   │   │   │   ├── list.ts
│   │   │   │   │   ├── create.ts
│   │   │   │   │   ├── update.ts
│   │   │   │   │   └── delete.ts
│   │   │   │   ├── graph/
│   │   │   │   │   └── nodes.ts        # GET /graph/nodes (with filter params)
│   │   │   │   ├── ai/
│   │   │   │   │   └── transcribe.ts   # POST /ai/transcribe (enqueues job)
│   │   │   │   ├── sync/
│   │   │   │   │   └── index.ts        # POST /sync — batch operation processor
│   │   │   │   ├── people/
│   │   │   │   │   ├── index.ts        # Registers sub-routes + prefix /people
│   │   │   │   │   ├── list.ts         # GET /people
│   │   │   │   │   ├── create.ts       # POST /people
│   │   │   │   │   ├── get.ts          # GET /people/:id
│   │   │   │   │   ├── update.ts       # PUT /people/:id
│   │   │   │   │   ├── delete.ts       # DELETE /people/:id
│   │   │   │   │   └── mentions.ts     # GET /people/:id/mentions
│   │   │   │   ├── mentions/
│   │   │   │   │   ├── create.ts       # POST /mentions
│   │   │   │   │   └── delete.ts       # DELETE /mentions/:id
│   │   │   │   └── dashboard/
│   │   │   │       └── summary.ts      # GET /dashboard/summary
│   │   │   ├── services/
│   │   │   │   ├── auth-service.ts
│   │   │   │   ├── note-service.ts
│   │   │   │   ├── note-service.test.ts
│   │   │   │   ├── dream-service.ts
│   │   │   │   ├── habit-service.ts
│   │   │   │   ├── nutrition-service.ts
│   │   │   │   ├── workout-service.ts
│   │   │   │   ├── event-service.ts
│   │   │   │   ├── graph-service.ts    # Neo4j queries
│   │   │   │   ├── sync-service.ts     # Processes SyncOperation batches
│   │   │   │   ├── person-service.ts   # Person CRUD
│   │   │   │   ├── mention-service.ts  # Create/delete Mention links (Person ↔ Entry)
│   │   │   │   ├── dashboard-service.ts # Promise.all aggregation
│   │   │   │   └── ai/
│   │   │   │       ├── whisper-client.ts    # HTTP client → Whisper container :9000
│   │   │   │       ├── embedding-service.ts # Calls Gemini gemini-embedding-2 (768 dims)
│   │   │   │       └── tagger-service.ts    # franc (language) + keyword rules (category)
│   │   │   ├── workers/               # BullMQ workers (started in main.ts alongside server)
│   │   │   │   ├── queue-registry.ts  # Defines and exports all Queue instances
│   │   │   │   ├── embedding-worker.ts
│   │   │   │   ├── transcription-worker.ts
│   │   │   │   └── graph-worker.ts
│   │   │   ├── schemas/               # Zod schemas for request validation
│   │   │   │   ├── note-schema.ts
│   │   │   │   ├── dream-schema.ts
│   │   │   │   ├── habit-schema.ts
│   │   │   │   ├── nutrition-schema.ts
│   │   │   │   ├── workout-schema.ts
│   │   │   │   ├── event-schema.ts
│   │   │   │   ├── auth-schema.ts
│   │   │   │   ├── sync-schema.ts
│   │   │   │   └── person-schema.ts
│   │   │   └── lib/
│   │   │       └── nexus-error.ts     # NexusError class
│   │   └── tests/
│   │       └── integration/
│   │           ├── routes/            # Supertest-based route tests
│   │           └── sync/              # Sync idempotency tests
│   │
│   ├── web/                           # Frontend — Vue.js 3 + Vite + Tailwind
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── vite.config.ts
│   │   ├── tailwind.config.ts         # All DESIGN.md tokens registered as CSS vars
│   │   ├── index.html
│   │   ├── Dockerfile
│   │   ├── public/
│   │   │   └── favicon.svg
│   │   └── src/
│   │       ├── main.ts                # createApp + install plugins (router, pinia, i18n, vue-query)
│   │       ├── App.vue
│   │       ├── router/
│   │       │   └── index.ts           # All routes + requiresAuth navigation guard
│   │       ├── stores/                # Pinia stores (UI + session state only)
│   │       │   ├── auth.store.ts      # { token, user, isAuthenticated }
│   │       │   └── ui.store.ts        # { sidebarCollapsed, locale }
│   │       ├── composables/           # TanStack Query wrappers — one file per domain
│   │       │   ├── useAuth.ts
│   │       │   ├── useNotes.ts
│   │       │   ├── useDreams.ts
│   │       │   ├── useHabits.ts
│   │       │   ├── useNutrition.ts
│   │       │   ├── useWorkouts.ts
│   │       │   ├── useEvents.ts
│   │       │   ├── useDashboard.ts
│   │       │   ├── useGraph.ts
│   │       │   └── usePeople.ts
│   │       ├── api/
│   │       │   ├── client.ts          # Axios instance + request/response interceptors
│   │       │   ├── notes.api.ts
│   │       │   ├── dreams.api.ts
│   │       │   ├── habits.api.ts
│   │       │   ├── nutrition.api.ts
│   │       │   ├── workouts.api.ts
│   │       │   ├── events.api.ts
│   │       │   ├── dashboard.api.ts
│   │       │   ├── graph.api.ts
│   │       │   ├── people.api.ts
│   │       │   └── auth.api.ts
│   │       ├── views/                 # One Vue component per route
│   │       │   ├── LoginView.vue
│   │       │   ├── DashboardView.vue
│   │       │   ├── NotesView.vue
│   │       │   ├── NoteDetailView.vue
│   │       │   ├── DreamsView.vue
│   │       │   ├── DreamDetailView.vue
│   │       │   ├── HabitsView.vue
│   │       │   ├── HabitDetailView.vue
│   │       │   ├── NutritionView.vue
│   │       │   ├── WorkoutsView.vue
│   │       │   ├── CalendarView.vue
│   │       │   ├── GraphView.vue
│   │       │   ├── PeopleView.vue
│   │       │   ├── PersonDetailView.vue
│   │       │   └── SettingsView.vue
│   │       ├── components/
│   │       │   ├── layout/
│   │       │   │   ├── AppSidebar.vue
│   │       │   │   └── AppHeader.vue
│   │       │   ├── dashboard/
│   │       │   │   ├── MetricCard.vue
│   │       │   │   ├── ProgressRing.vue
│   │       │   │   ├── HabitWidget.vue
│   │       │   │   ├── CalendarWidget.vue
│   │       │   │   ├── NutritionWidget.vue
│   │       │   │   └── GraphPreview.vue
│   │       │   ├── capture/
│   │       │   │   ├── QuickCaptureButton.vue
│   │       │   │   └── VoiceRecorder.vue
│   │       │   ├── notes/
│   │       │   │   ├── NoteRow.vue
│   │       │   │   └── NoteForm.vue
│   │       │   ├── dreams/
│   │       │   │   ├── DreamRow.vue
│   │       │   │   └── DreamForm.vue
│   │       │   ├── habits/
│   │       │   │   ├── HabitRow.vue
│   │       │   │   └── HabitHeatmap.vue
│   │       │   ├── nutrition/
│   │       │   │   ├── MealEntryRow.vue
│   │       │   │   ├── IngredientSearch.vue
│   │       │   │   └── MacroRings.vue
│   │       │   ├── calendar/
│   │       │   │   ├── CalendarMonthView.vue
│   │       │   │   └── CalendarWeekView.vue
│   │       │   ├── graph/
│   │       │   │   └── IdeaGraph.vue  # D3.js SVG wrapper
│   │       │   ├── people/
│   │       │   │   ├── PersonRow.vue
│   │       │   │   ├── PersonForm.vue
│   │       │   │   └── MentionPicker.vue  # Shared @mention input, used in Note/Dream/Event forms
│   │       │   └── ui/                # Reusable design-system primitives
│   │       │       ├── CategoryChip.vue
│   │       │       ├── EntryRow.vue
│   │       │       ├── SkeletonRow.vue
│   │       │       └── AppButton.vue
│   │       └── i18n/
│   │           ├── index.ts           # vue-i18n setup
│   │           ├── fr.json
│   │           ├── en.json
│   │           └── es.json
│   │
│   └── mobile/                        # React Native + Expo
│       ├── package.json
│       ├── tsconfig.json
│       ├── app.json                   # Expo config
│       ├── app/                       # Expo Router file-based routing
│       │   ├── _layout.tsx            # Root layout + auth guard
│       │   ├── (auth)/
│       │   │   └── login.tsx
│       │   ├── (tabs)/
│       │   │   ├── _layout.tsx        # Bottom tab bar (Dashboard, Capture, Santé, Habitudes)
│       │   │   ├── index.tsx          # Dashboard tab
│       │   │   ├── capture.tsx        # Capture Hub (Notes + Dreams segmented)
│       │   │   ├── sante.tsx          # Santé Hub (Nutrition + Workouts segmented)
│       │   │   └── habitudes.tsx      # Habitudes tab
│       │   ├── notes/[id].tsx
│       │   ├── dreams/
│       │   │   ├── new.tsx
│       │   │   └── [id].tsx
│       │   ├── habits/[id].tsx
│       │   ├── nutrition/
│       │   │   ├── ingredient-search.tsx
│       │   │   └── barcode-scan.tsx
│       │   ├── calendar/index.tsx
│       │   ├── graph/index.tsx
│       │   ├── people/
│       │   │   ├── index.tsx
│       │   │   └── [id].tsx
│       │   └── settings/index.tsx
│       ├── src/
│       │   ├── components/
│       │   │   ├── dashboard/
│       │   │   │   ├── MetricCard.tsx
│       │   │   │   ├── ProgressRing.tsx
│       │   │   │   ├── HabitWidget.tsx
│       │   │   │   ├── CalendarWidget.tsx
│       │   │   │   └── NutritionWidget.tsx
│       │   │   ├── capture/
│       │   │   │   ├── CaptureSheet.tsx   # Bottom sheet (90% height)
│       │   │   │   └── VoiceRecorder.tsx
│       │   │   ├── habits/
│       │   │   │   ├── HabitRow.tsx
│       │   │   │   └── HabitHeatmap.tsx
│       │   │   ├── nutrition/
│       │   │   │   ├── IngredientRow.tsx
│       │   │   │   └── QuantitySheet.tsx
│       │   │   ├── sync/
│       │   │   │   └── SyncStatusBar.tsx  # Offline/syncing/synced indicator
│       │   │   └── ui/
│       │   │       ├── CategoryChip.tsx
│       │   │       ├── EntryRow.tsx
│       │   │       ├── SkeletonRow.tsx
│       │   │       └── EventChip.tsx
│       │   ├── hooks/                 # TanStack Query + WatermelonDB hooks
│       │   │   ├── useAuth.ts
│       │   │   ├── useNotes.ts
│       │   │   ├── useDreams.ts
│       │   │   ├── useHabits.ts
│       │   │   ├── useNutrition.ts
│       │   │   ├── useWorkouts.ts
│       │   │   ├── useEvents.ts
│       │   │   ├── useDashboard.ts
│       │   │   ├── useSync.ts
│       │   │   └── usePeople.ts
│       │   ├── offline/               # WatermelonDB offline layer
│       │   │   ├── database.ts        # WatermelonDB instance + schema
│       │   │   ├── models/
│       │   │   │   ├── NoteModel.ts
│       │   │   │   ├── DreamModel.ts
│       │   │   │   ├── HabitLogModel.ts
│       │   │   │   ├── MealEntryModel.ts
│       │   │   │   ├── ExerciseModel.ts, WorkoutLogModel.ts, WorkoutExerciseModel.ts, WorkoutSetModel.ts  # Epic 12
│       │   │   │   ├── EventModel.ts
│       │   │   │   ├── PersonModel.ts
│       │   │   │   └── MentionModel.ts
│       │   │   ├── sync-queue.ts      # Reads WatermelonDB unsyncedChanges → SyncOperation[]
│       │   │   ├── sync-executor.ts   # POST /sync → apply server response → mark synced
│       │   │   └── network-monitor.ts # NetInfo listener → triggers sync on reconnect
│       │   ├── api/
│       │   │   ├── client.ts          # Axios instance (base URL from Zustand ui.store)
│       │   │   ├── notes.api.ts
│       │   │   ├── dreams.api.ts
│       │   │   ├── habits.api.ts
│       │   │   ├── nutrition.api.ts
│       │   │   ├── workouts.api.ts
│       │   │   ├── events.api.ts
│       │   │   ├── dashboard.api.ts
│       │   │   ├── people.api.ts
│       │   │   └── auth.api.ts
│       │   ├── store/                 # Zustand UI state (not server/offline data)
│       │   │   ├── auth.store.ts      # { accessToken, user, isAuthenticated }
│       │   │   └── ui.store.ts        # { syncStatus, locale, pcBaseUrl }
│       │   ├── i18n/
│       │   │   ├── index.ts
│       │   │   ├── fr.json
│       │   │   ├── en.json
│       │   │   └── es.json
│       │   └── widgets/               # Expo home-screen widgets
│       │       ├── capture-widget/    # Quick note/dream creation
│       │       └── calendar-widget/   # Today's events display
│       └── tests/
│           ├── unit/
│           └── e2e/
│
└── infrastructure/
    ├── docker-compose.yml             # Production services (all 7 containers)
    ├── docker-compose.dev.yml         # Dev overrides (volume mounts for hot reload)
    ├── nginx/
    │   └── nginx.conf                 # /api → api:3001 | / → web:80
    └── scripts/
        ├── start.sh                   # docker compose up -d + run migrations
        ├── backup.sh                  # pg_dump + neo4j-admin dump
        └── seed.ts                    # Create initial User + default preferences
```

### Architectural Boundaries

**API Boundaries:**

| Layer | Rule |
|---|---|
| Routes ↔ Services | Routes validate input with Zod schemas, call exactly one service method per handler, return envelope |
| Services ↔ Databases | Services call Prisma/Neo4j/Redis directly — no repository layer |
| Services ↔ Workers | Services enqueue BullMQ jobs for async work (embeddings, transcription, graph sync) — never process inline |
| API ↔ Open Food Facts | Only `nutrition-service.ts` calls Open Food Facts — no client-side calls allowed |
| API ↔ Whisper | Only `whisper-client.ts` calls the Whisper container — invoked only from `transcription-worker.ts` |
| API ↔ Gemini | Only `ai/embedding-service.ts`, `ai/llm-chat-service.ts` and `ai/speech-service.ts` (dictation transcription since 2026-09-25 — inline audio, `NEXUS_TRANSCRIPTION_PROVIDER=gemini|whisper`, Whisper fallback for refused requests) call Gemini, through the shared HTTP helper `ai/gemini-client.ts` (`generativelanguage.googleapis.com/v1beta`, header `x-goog-api-key`, typed `GeminiError`: quota/unavailable retryable, auth/bad_request unrecoverable), invoked only from BullMQ workers (embedding-worker, chat-worker, sort-worker — Story 17.2, structured JSON output via `generateJson` + `responseSchema`, validated item by item with zod) — never from a route handler. Date arithmetic stays in code: the sort prompt carries a 14-day calendar and "avant X" comes back as `before: true`. Embeddings use text task prefixes (`title: none | text:` for notes/dreams, `task: search result | query:` for the chat question). The chat's context is retrieved notes + a 28-day health summary (`health-context-service.ts`); dreams are not sent to the chat. *(Ollama until Epic 16.)* |

**Component Boundaries (web):**

| Layer | Rule |
|---|---|
| Views ↔ Components | Views compose domain components; they do not contain business logic |
| Components ↔ Server data | Components use composables only — never import from `api/` directly |
| Composables ↔ TanStack Query | Each composable owns one domain's queries and mutations |
| Stores ↔ Server data | Pinia stores hold only UI/session state — TanStack Query cache owns server data |

**Data Boundaries:**

| Concern | Owner |
|---|---|
| Structured domain data | PostgreSQL (via Prisma) |
| Graph topology (nodes + edges) | Neo4j |
| Session state, job queues | Redis |
| Mobile offline entities | WatermelonDB (SQLite) |
| Embeddings | PostgreSQL `Note.embedding Float[]` and `Dream.embedding Float[]` |

### Requirements to Structure Mapping

| FR Domain | API Routes | Services | Workers | Web Views + Components | Mobile Screens |
|---|---|---|---|---|---|
| Quick Capture (FR-1–4) | `POST /notes`, `POST /ai/transcribe` | `note-service`, `ai/tagger-service`, `ai/whisper-client` | `transcription-worker`, `embedding-worker` | `DashboardView` + `QuickCaptureButton`, `VoiceRecorder` | `(tabs)/capture` + `CaptureSheet`, `VoiceRecorder` |
| Dream Journal (FR-5–6) | `CRUD /dreams` | `dream-service` | `embedding-worker`, `graph-worker` | `DreamsView`, `DreamDetailView`, `DreamForm`, `DreamRow` | `dreams/new`, `dreams/[id]` |
| Habit Tracker (FR-7–9) | `CRUD /habits`, `POST /habits/:id/log` | `habit-service` | — | `HabitsView`, `HabitDetailView`, `HabitRow`, `HabitHeatmap` | `(tabs)/habitudes`, `habits/[id]` |
| Nutrition (FR-10–12, FR-14) | `/nutrition/*` | `nutrition-service` | — | `NutritionView`, `IngredientSearch`, `MacroRings` | `(tabs)/sante`, `nutrition/ingredient-search`, `nutrition/barcode-scan` |
| Entraînement (FR-13, FR-30–31) | `CRUD /workouts`, `/exercises`, `GET /exercises/:id/progress` | `workout-service`, `exercise-service` | — | `WorkoutsView`, `WorkoutDetailView`, `ExerciseProgressView` | `(tabs)/sante` (Workouts segment), `workouts/[id]`, `exercises/[id]` + `components/workouts/` (SetRow, RestTimer, Stopwatch, ExercisePicker) |
| Calendar (FR-15–18) | `CRUD /events` | `event-service` | — | `CalendarView`, `CalendarWidget`, `CalendarMonthView`, `CalendarWeekView` | `calendar/index` + widget |
| Idea Graph (FR-19–20) | `GET /graph/nodes` | `graph-service` | `embedding-worker`, `graph-worker` | `GraphView`, `IdeaGraph.vue` | `graph/index` |
| Dashboard (FR-21–22) | `GET /dashboard/summary` | `dashboard-service` | — | `DashboardView` + all dashboard widgets | `(tabs)/index` |
| Authentication (FR-23–24) | `/auth/*` | `auth-service` | — | `LoginView` | `(auth)/login` |
| Offline Sync (FR-25–27) | `POST /sync` | `sync-service` | — | — (sync is mobile-only) | `offline/` layer + `SyncStatusBar` |
| Personnes (FR-28–29) | `CRUD /people`, `/mentions` | `person-service`, `mention-service` | — | `PeopleView`, `PersonDetailView`, `MentionPicker` | `people/index`, `people/[id]` |

### Data Flow — Key Flows

**Flow A — Note saved (online, web):**
1. `QuickCaptureButton.vue` → composable mutation → `POST /api/v1/notes`
2. Route → `createNoteSchema.parse()` → `noteService.create()`
3. `noteService` → `prisma.note.create()` + `franc()` for language + keyword tagger for category
4. `noteService` → `embeddingQueue.add('generate-embeddings', { noteId })` + `graphQueue.add('sync-graph-node', { entityId: noteId, operation: 'upsert' })`
5. Response `{ data: note, error: null }` → TanStack Query cache invalidation `['notes', 'list']`
6. Background: `embedding-worker` calls Gemini → updates `Note.embedding` (768) → `compute-graph-edges` job
7. Background: `graph-worker` syncs Neo4j node + eventually computes new edges

**Flow B — Offline meal log (mobile):**
1. `sante.tsx` → `IngredientRow.tsx` → quantity sheet → `useMealEntry.create()`
2. Hook writes directly to WatermelonDB `MealEntryModel` (no network call)
3. WatermelonDB marks the record as locally modified (unsynced change)
4. `SyncStatusBar.tsx` reads pending count from WatermelonDB
5. On reconnect: `network-monitor.ts` fires → `sync-executor.ts` calls `sync-queue.ts`
6. `sync-queue.ts` reads WatermelonDB `unsyncedChanges()` → builds `SyncOperation[]`
7. `POST /api/v1/sync` with idempotency keys → `sync-service.ts` applies operations to PostgreSQL
8. Response → `sync-executor.ts` marks WatermelonDB records as synced
9. `SyncStatusBar` shows "Synced." for 3s then dismisses

---

## Architecture Validation Results

### Coherence Validation ✅

**Decision Compatibility:**
All technology choices are compatible. pnpm workspaces + TypeScript strict mode work across all three apps. BullMQ runs on the same Redis instance used for session state — no port conflicts. WatermelonDB is SQLite-backed and self-contained in the mobile app. Neo4j and PostgreSQL serve distinct roles with no data duplication by design. Ollama and Whisper run as separate containers with no interdependency.

**Pattern Consistency:**
The `{ data, error }` envelope, `SCREAMING_SNAKE_CASE` error codes, `camelCase` JSON fields, and UUID v4 entity IDs are consistent across all 30+ API routes. BullMQ job naming and typed payloads in `packages/types/src/jobs.ts` prevent worker/producer mismatches. File naming conventions (kebab-case files, PascalCase component files) are consistent across both frontend apps.

**Structure Alignment:**
The monorepo structure in `packages/types` creates a clean shared-type contract. All three apps import from `@nexus/types`. The Prisma schema is the single source of truth for the data model; WatermelonDB models mirror only the mobile-relevant subset. The service layer in the API aligns cleanly with the 9 FR domains.

### Requirements Coverage Validation ✅

**Functional Requirements Coverage:**
All 27 FRs are architecturally covered:
- FR-1–4 (Quick Capture): Note CRUD + `franc` language detection + keyword tagger + Whisper worker + offline audio queuing in WatermelonDB
- FR-5–6 (Dreams): Dream CRUD with structured fields + embedding pipeline
- FR-7–9 (Habits): Habit CRUD + HabitLog + streak computation in `habit-service`
- FR-10–14 (Nutrition): Open Food Facts proxy + barcode route + MealEntry CRUD + macro aggregation
- FR-15–18 (Calendar): Event CRUD + mobile widget in `src/widgets/calendar-widget/`
- FR-19–20 (Idea Graph): BullMQ embedding pipeline → Neo4j + D3.js `IdeaGraph.vue`
- FR-21–22 (Dashboard): `GET /dashboard/summary` aggregation + stale-while-revalidate
- FR-23–24 (Auth): JWT + TOTP (speakeasy) + Expo SecureStore
- FR-25–27 (Sync): WatermelonDB + `sync-executor.ts` + `SyncStatusBar.tsx`

**Non-Functional Requirements Coverage:**
- Privacy: All AI/ML local; Open Food Facts proxy prevents PII leakage; no telemetry ✅
- Performance: Dashboard single-endpoint aggregation; Redis for session; TanStack Query caching ✅
- Security: JWT middleware on all routes; TOTP; Expo SecureStore; httpOnly cookies on web ✅
- Multilingual: `vue-i18n` (web) + `expo-localization` (mobile); `franc-min` for content detection ✅
- Offline durability: WatermelonDB persists before sync; audio in Expo FileSystem before queue ✅
- Accessibility: Component implementations must follow EXPERIENCE.md floor (enforced in stories) ✅

### Implementation Readiness Validation ✅

**Decision Completeness:**
All critical decisions have specific library choices with clear rationale. The only V1 deferred decision (pgvector) has an explicit alternative (JSON array on the model). No blocking unknowns remain.

**Structure Completeness:**
The directory tree is specific — no placeholder `<module>/` entries. Every FR domain maps to named files. Integration points (BullMQ job payloads, sync protocol, dashboard endpoint contract) are typed in `packages/types`.

**Pattern Completeness:**
All 9 conflict categories (naming, structure, format, communication, process) have explicit rules with examples and anti-patterns documented.

### Gap Analysis Results

**Critical Gaps:** None — all 27 FRs are architecturally covered.

**Important Gaps (address in early stories):**
1. **Prisma schema** — not yet written; must be the first implementation artifact (blocking all other API stories)
2. **WatermelonDB schema** — not yet written; blocking all mobile offline stories
3. **Docker Compose file** — not yet created; blocking local development for all team members
4. **`packages/types` seed** — initial type definitions needed before any app code can compile

**Nice-to-Have (address if time allows in V1):**
1. **Turborepo** for parallel builds — not needed until build times become painful
2. **pgvector extension** for embedding queries — JSON array is sufficient for V1 graph edge computation
3. **OpenAPI/Swagger spec** generated from Zod schemas — useful for documentation but not blocking

### Architecture Completeness Checklist

**Requirements Analysis**

- [x] Project context thoroughly analyzed
- [x] Scale and complexity assessed
- [x] Technical constraints identified
- [x] Cross-cutting concerns mapped

**Architectural Decisions**

- [x] Critical decisions documented with versions
- [x] Technology stack fully specified
- [x] Integration patterns defined
- [x] Performance considerations addressed

**Implementation Patterns**

- [x] Naming conventions established
- [x] Structure patterns defined
- [x] Communication patterns specified
- [x] Process patterns documented

**Project Structure**

- [x] Complete directory structure defined
- [x] Component boundaries established
- [x] Integration points mapped
- [x] Requirements to structure mapping complete

### Architecture Readiness Assessment

**Overall Status: READY FOR IMPLEMENTATION**

**Confidence Level: High** — stack is pre-decided, all 27 FRs map to concrete files, patterns are fully specified.

**Key Strengths:**
- Offline sync architecture is explicit and idempotent — the hardest problem is solved before implementation starts
- `packages/types` contract prevents API/client drift across the 3-app monorepo
- BullMQ on existing Redis cleanly separates async work from request handlers
- WatermelonDB is the right fit for offline-first mobile — not an afterthought

**Areas for Future Enhancement (V1.5+):**
- pgvector for semantic embedding search queries
- mDNS backend discovery (eliminate manual IP configuration)
- Turborepo build orchestration
- GitHub Actions CI for automated testing

### Implementation Handoff

**AI Agent Guidelines:**
1. Follow all decisions in this document exactly — no re-selection of libraries
2. Always use `packages/types` for shared types — never redeclare entity shapes in app code
3. Use the `{ data, error }` envelope on every API route — enforced by the error handler plugin
4. Queue BullMQ jobs for all async work — never process embeddings or transcription inline
5. WatermelonDB is the only persistent store on mobile — Zustand holds only session/UI state

**First Implementation Priority — the three foundation stories (in order):**
1. **Monorepo scaffold** — root workspace, `packages/types` seed, Docker Compose, `.env.example`
2. **Prisma schema + migrations** — all models, run `prisma migrate dev`, verify schema
3. **Auth routes** — `POST /auth/login`, `POST /auth/refresh`, JWT plugin, Fastify error handler — all subsequent stories depend on authentication
