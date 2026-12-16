---
baseline_commit: 8b66ae79c5bb79b951e2d1eef10fb170409c9588
---

# Story 1.1: Monorepo Scaffold, Docker Compose, and Shared Types

Status: review

## Story

As Mel (developer),
I want the NEXUS project structure initialized with all services running locally,
so that I can start building features on a stable, reproducible foundation.

## Acceptance Criteria

1. **Given** a fresh machine with pnpm and Docker installed, **when** `pnpm install` is run at the repo root, **then** all workspace dependencies resolve without errors across `apps/api`, `apps/web`, `apps/mobile`, and `packages/types`.

2. **Given** the `infrastructure/docker-compose.yml` file, **when** `docker compose up -d` is run, **then** all 7 containers (postgres, neo4j, redis, whisper, api, web, nginx) start and pass their health checks within 60 seconds.

3. **Given** the `packages/types/src/` package, **when** any app imports from `@nexus/types`, **then** entity types (`Note`, `Dream`, `Habit`, etc.), `ApiResponse<T>`, `ApiError`, `SyncOperation`, and BullMQ job payload types are available without TypeScript errors.

4. **Given** `.env.example` at the repo root, **when** copied to `.env` and all variables are filled, **then** all `NEXUS_` environment variables are documented with their purpose and example values.

5. **Given** the Prisma setup in `apps/api/prisma/schema.prisma`, **when** `prisma migrate dev --name init` is run, **then** the PostgreSQL database is created with the `User` table and migration succeeds.

6. **Given** the shared `tsconfig.base.json` at the repo root, **when** any app's `tsconfig.json` extends it, **then** TypeScript strict mode is enabled and `paths` for `@nexus/types` resolve correctly.

## Tasks / Subtasks

- [x] Task 1 — Monorepo root scaffold (AC: 1, 6)
  - [x] Create root `package.json` with pnpm workspaces config (`apps/*`, `packages/*`)
  - [x] Create `pnpm-workspace.yaml`
  - [x] Create `tsconfig.base.json` with strict mode + `@nexus/types` path alias
  - [x] Create `.nvmrc` pinned to Node.js 20 LTS
  - [x] Create `eslint.config.js` (flat ESLint config, shared across all apps)
  - [x] Create `.prettierrc`
  - [x] Create `.gitignore` (node_modules, dist, .env, *.local)

- [x] Task 2 — `packages/types` shared types package (AC: 3)
  - [x] Create `packages/types/package.json` with name `@nexus/types`
  - [x] Create `packages/types/tsconfig.json` extending `../../tsconfig.base.json`
  - [x] Create `packages/types/src/entities.ts` — all domain entity interfaces
  - [x] Create `packages/types/src/api.ts` — `ApiResponse<T>`, `ApiError`, all request/response DTOs
  - [x] Create `packages/types/src/sync.ts` — `SyncOperation`, `SyncRequest`, `SyncResponse`
  - [x] Create `packages/types/src/jobs.ts` — BullMQ job payload interfaces
  - [x] Create `packages/types/src/enums.ts` — `EntityType`, `OperationType`, `MealType`, `Frequency`, etc.
  - [x] Create `packages/types/src/index.ts` — re-exports everything
  - [x] Verify `pnpm build` on `packages/types` succeeds

- [x] Task 3 — `apps/api` skeleton (AC: 1, 5)
  - [x] Create `apps/api/package.json` with all required dependencies
  - [x] Create `apps/api/tsconfig.json` extending `../../tsconfig.base.json`
  - [x] Create `apps/api/Dockerfile`
  - [x] Create `apps/api/prisma/schema.prisma` — datasource, generator, `User` model only
  - [x] Run `prisma migrate dev --name init` and verify `User` table created in PostgreSQL
  - [x] Create `apps/api/src/config/env.ts` (Zod-validated env export) — stub for now

- [x] Task 4 — `apps/web` skeleton (AC: 1)
  - [x] Scaffold with `pnpm create vite@latest apps/web -- --template vue-ts`
  - [x] Add TanStack Query, Pinia, Vue Router, Axios, vue-i18n, D3, tailwindcss
  - [x] Create `apps/web/tailwind.config.ts` with NEXUS design token stubs (full tokens in Story 1.4)
  - [x] Verify `pnpm build` succeeds

- [x] Task 5 — `apps/mobile` skeleton (AC: 1)
  - [x] Scaffold with `npx create-expo-app@latest apps/mobile --template blank-typescript`
  - [x] Add TanStack Query, Zustand, Axios, expo-secure-store, expo-file-system, WatermelonDB
  - [x] Verify Expo build starts without errors

- [x] Task 6 — Docker Compose infrastructure (AC: 2, 4)
  - [x] Create `infrastructure/docker-compose.yml` with all 7 services + health checks
  - [x] Create `infrastructure/docker-compose.dev.yml` with volume mounts for hot reload
  - [x] Create `infrastructure/nginx/nginx.conf` — `/api` → `api:3001`, `/` → `web:80`
  - [x] Create `infrastructure/scripts/start.sh`
  - [x] Create `.env.example` with all `NEXUS_` variables documented
  - [x] Run `docker compose up -d` and verify all 7 containers healthy within 60s

- [x] Task 7 — Verify workspace integration (AC: 1, 3, 6)
  - [x] `pnpm install` from root resolves all workspace deps without errors
  - [x] Each app can import from `@nexus/types` without TypeScript errors
  - [x] TypeScript strict mode active in all three apps (no implicit any, strict null checks)

## Dev Notes

### Critical Architecture Constraints — Follow Exactly

**Package manager:** pnpm only. Never npm or yarn. Use `pnpm-workspace.yaml` for workspace definition.

**Monorepo structure (exact paths from architecture.md):**
```
nexus/
├── package.json                     # workspace root
├── pnpm-workspace.yaml              # packages: ['apps/*', 'packages/*']
├── .nvmrc                           # "20" (Node LTS)
├── tsconfig.base.json
├── eslint.config.js
├── .prettierrc
├── .env.example
├── .gitignore
├── packages/types/
│   ├── package.json                 # name: "@nexus/types"
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts
│       ├── entities.ts
│       ├── api.ts
│       ├── sync.ts
│       ├── jobs.ts
│       └── enums.ts
├── apps/api/
│   ├── package.json
│   ├── tsconfig.json
│   ├── Dockerfile
│   └── prisma/
│       ├── schema.prisma
│       └── migrations/
├── apps/web/
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   └── tailwind.config.ts
├── apps/mobile/
│   ├── package.json
│   ├── tsconfig.json
│   └── app.json
└── infrastructure/
    ├── docker-compose.yml
    ├── docker-compose.dev.yml
    ├── nginx/nginx.conf
    └── scripts/start.sh
```

### `packages/types` — Complete Type Contracts

**`src/entities.ts` — All domain entities (interface definitions):**
```typescript
export interface User {
  id: string          // UUID v4
  email: string
  passwordHash: string
  totpSecret: string | null
  totpEnabled: boolean
  nutritionTargets: NutritionTargets | null
  createdAt: string   // ISO 8601 UTC
  updatedAt: string
}

export interface Note {
  id: string
  userId: string
  content: string
  tags: string[]
  language: string | null
  embedding: number[] | null  // 768-dim float array (nomic-embed-text)
  pendingTranscription: boolean
  createdAt: string
  updatedAt: string
}

export interface Dream {
  id: string
  userId: string
  title: string | null
  narrative: string | null
  emotions: string[]
  symbols: string[]
  clarityRating: number | null  // 1–5
  embedding: number[] | null
  createdAt: string
  updatedAt: string
}

export interface Habit {
  id: string
  userId: string
  name: string
  icon: string
  colour: string  // hex color string
  frequency: Frequency
  streak: number
  archived: boolean
  createdAt: string
  updatedAt: string
}

export interface HabitLog {
  id: string
  habitId: string
  userId: string
  date: string     // YYYY-MM-DD
  completed: boolean
  createdAt: string
}

export interface NutritionTargets {
  calories: number
  protein: number  // grams
  carbs: number
  fat: number
}

export interface MealEntry {
  id: string
  userId: string
  date: string     // YYYY-MM-DD
  mealType: MealType
  food: string
  calories: number
  protein: number
  carbs: number
  fat: number
  quantity: number
  unit: string
  createdAt: string
}

export interface WorkoutLog {
  id: string
  userId: string
  date: string
  name: string
  exerciseSets: ExerciseSet[]
  createdAt: string
  updatedAt: string
}

export interface ExerciseSet {
  id: string
  workoutLogId: string
  exercise: string
  sets: number
  reps: number | null
  weight: number | null  // kg
  duration: number | null  // seconds
  notes: string | null
}

export interface Event {
  id: string
  userId: string
  title: string
  date: string       // YYYY-MM-DD
  startTime: string | null  // HH:MM
  endTime: string | null
  description: string | null
  allDay: boolean
  createdAt: string
  updatedAt: string
}
```

**`src/api.ts` — API envelope and DTOs:**
```typescript
export type ApiResponse<T> = 
  | { data: T; error: null }
  | { data: null; error: ApiError }

export interface ApiError {
  code: string       // SCREAMING_SNAKE_CASE — e.g. 'INVALID_CREDENTIALS'
  message: string
  statusCode: number
}

// Auth DTOs
export interface LoginRequest { email: string; password: string }
export interface LoginResponse { accessToken: string; user: { id: string; email: string } }
export interface RefreshResponse { accessToken: string }

// Notes DTOs
export interface CreateNoteRequest { content: string }
export interface UpdateNoteRequest { content: string }

// Dreams DTOs
export interface CreateDreamRequest {
  title?: string | null
  narrative?: string | null
  emotions?: string[]
  symbols?: string[]
  clarityRating?: number | null
}

// Habits DTOs
export interface CreateHabitRequest {
  name: string
  icon: string
  colour: string
  frequency: import('./enums').Frequency
}
export interface LogHabitRequest { completed: boolean; date: string }

// Nutrition DTOs
export interface CreateMealEntryRequest {
  date: string; mealType: import('./enums').MealType
  food: string; calories: number; protein: number; carbs: number; fat: number
  quantity: number; unit: string
}
export interface NutritionLogResponse {
  entries: import('./entities').MealEntry[]
  totals: { calories: number; protein: number; carbs: number; fat: number }
}

// Workout DTOs
export interface CreateWorkoutRequest { date: string; name: string }

// Event DTOs
export interface CreateEventRequest {
  title: string; date: string
  startTime?: string | null; endTime?: string | null
  description?: string | null; allDay?: boolean
}

// Dashboard DTO
export interface DashboardSummary {
  habits: { pending: import('./entities').Habit[]; completedToday: number; totalToday: number }
  events: { today: import('./entities').Event[]; upcoming: import('./entities').Event[] }
  notes: { recent: import('./entities').Note[] }
  nutrition: { totalCalories: number; targets: import('./entities').NutritionTargets | null; macros: { protein: number; carbs: number; fat: number } }
  streaks: { active: Array<{ habit: import('./entities').Habit; streak: number }> }
}

// Graph DTO
export interface GraphNode { id: string; type: 'note' | 'dream'; userId: string; label: string; createdAt: string }
export interface GraphEdge { source: string; target: string; score: number; computedAt: string }
export interface GraphNodesResponse { nodes: GraphNode[]; edges: GraphEdge[] }
```

**`src/sync.ts` — Sync operation types:**
```typescript
export interface SyncOperation {
  idempotencyKey: string   // UUID v4, client-generated
  operationType: 'create' | 'update' | 'delete'
  entityType: 'note' | 'dream' | 'habit_log' | 'meal_entry' | 'exercise_set' | 'event'
  entityId: string         // UUID v4, client-generated for creates
  payload: Record<string, unknown>
  clientTimestamp: string  // ISO 8601 UTC
}

export interface SyncRequest { operations: SyncOperation[] }

export interface SyncResult { idempotencyKey: string; success: boolean; error?: string }
export interface SyncResponse { results: SyncResult[]; processedAt: string }
```

**`src/jobs.ts` — BullMQ job payload types:**
```typescript
export interface GenerateEmbeddingsJob { entityType: 'note' | 'dream'; entityId: string }
export interface TranscribeAudioJob { noteId: string; audioPath: string; userId: string }
export interface SyncGraphNodeJob { entityType: 'note' | 'dream'; entityId: string; operation: 'upsert' | 'delete' }
export interface ComputeGraphEdgesJob { entityType: 'note' | 'dream'; entityId: string }
```

**`src/enums.ts`:**
```typescript
export enum Frequency { DAILY = 'daily', WEEKLY = 'weekly' }
export enum MealType { BREAKFAST = 'breakfast', LUNCH = 'lunch', DINNER = 'dinner', SNACK = 'snack' }
export enum EntityType { NOTE = 'note', DREAM = 'dream', HABIT_LOG = 'habit_log', MEAL_ENTRY = 'meal_entry', EXERCISE_SET = 'exercise_set', EVENT = 'event' }
export enum OperationType { CREATE = 'create', UPDATE = 'update', DELETE = 'delete' }
```

### `apps/api` Dependencies (exact library list)

```json
{
  "dependencies": {
    "fastify": "^4",
    "@fastify/jwt": "^8",
    "@fastify/cookie": "^9",
    "fastify-plugin": "^4",
    "@prisma/client": "^5",
    "zod": "^3",
    "bullmq": "^5",
    "ioredis": "^5",
    "neo4j-driver": "^5",
    "multer": "^1",
    "franc-min": "^6",
    "speakeasy": "^2",
    "qrcode": "^1",
    "@nexus/types": "workspace:*"
  },
  "devDependencies": {
    "prisma": "^5",
    "typescript": "^5",
    "@types/node": "^20",
    "tsx": "^4",
    "vitest": "^1"
  }
}
```

### Prisma Schema — User Model (Story 1.1 scope only)

```prisma
// apps/api/prisma/schema.prisma
datasource db {
  provider = "postgresql"
  url      = env("NEXUS_DATABASE_URL")
}

generator client {
  provider = "prisma-client-js"
}

model User {
  id              String    @id @default(uuid())
  email           String    @unique
  passwordHash    String
  totpSecret      String?
  totpEnabled     Boolean   @default(false)
  nutritionTargets Json?
  createdAt       DateTime  @default(now())
  updatedAt       DateTime  @updatedAt
}
```

**Future models** (Note, Dream, Habit, etc.) are added in their respective epic stories. Do NOT add them in story 1.1 — the Prisma schema grows incrementally.

### Docker Compose — All 7 Services with Health Checks

```yaml
# infrastructure/docker-compose.yml
version: '3.9'
services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: nexus
      POSTGRES_USER: nexus
      POSTGRES_PASSWORD: ${NEXUS_POSTGRES_PASSWORD}
    ports: ["5432:5432"]
    volumes: [postgres_data:/var/lib/postgresql/data]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U nexus"]
      interval: 10s
      timeout: 5s
      retries: 5

  neo4j:
    image: neo4j:5
    environment:
      NEO4J_AUTH: neo4j/${NEXUS_NEO4J_PASSWORD}
    ports: ["7474:7474", "7687:7687"]
    volumes: [neo4j_data:/data]
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://localhost:7474"]
      interval: 10s
      timeout: 5s
      retries: 6

  redis:
    image: redis:7-alpine
    ports: ["6379:6379"]
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 3s
      retries: 5

  whisper:
    image: onerahmet/openai-whisper-asr-webservice:latest
    ports: ["9000:9000"]
    environment:
      ASR_MODEL: base
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://localhost:9000/docs"]
      interval: 15s
      timeout: 10s
      retries: 4

  api:
    build: ../apps/api
    ports: ["3001:3001"]
    environment:
      NEXUS_DATABASE_URL: postgresql://nexus:${NEXUS_POSTGRES_PASSWORD}@postgres:5432/nexus
      NEXUS_REDIS_URL: redis://redis:6379
      NEXUS_NEO4J_URI: bolt://neo4j:7687
      NEXUS_NEO4J_USER: neo4j
      NEXUS_NEO4J_PASSWORD: ${NEXUS_NEO4J_PASSWORD}
      NEXUS_JWT_SECRET: ${NEXUS_JWT_SECRET}
      NEXUS_JWT_REFRESH_SECRET: ${NEXUS_JWT_REFRESH_SECRET}
      NEXUS_TOTP_ENCRYPTION_KEY: ${NEXUS_TOTP_ENCRYPTION_KEY}
      NEXUS_OLLAMA_BASE_URL: ${NEXUS_OLLAMA_BASE_URL}
      NEXUS_WHISPER_BASE_URL: http://whisper:9000
      NEXUS_OPEN_FOOD_FACTS_BASE_URL: https://world.openfoodfacts.org
    depends_on:
      postgres: { condition: service_healthy }
      redis: { condition: service_healthy }
      neo4j: { condition: service_healthy }
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://localhost:3001/health"]
      interval: 10s
      timeout: 5s
      retries: 5

  web:
    build: ../apps/web
    ports: ["80:80"]
    depends_on: [api]

  nginx:
    image: nginx:alpine
    ports: ["80:80"]
    volumes: [./nginx/nginx.conf:/etc/nginx/conf.d/default.conf:ro]
    depends_on: [api, web]

volumes:
  postgres_data:
  neo4j_data:
```

### Nginx Config

```nginx
# infrastructure/nginx/nginx.conf
server {
  listen 80;

  location /api {
    proxy_pass http://api:3001;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
  }

  location / {
    proxy_pass http://web:80;
    proxy_set_header Host $host;
  }
}
```

### `.env.example` — All Variables

```dotenv
# Database
NEXUS_DATABASE_URL=postgresql://nexus:yourpassword@localhost:5432/nexus
NEXUS_POSTGRES_PASSWORD=yourpassword

# Neo4j Graph Database
NEXUS_NEO4J_URI=bolt://localhost:7687
NEXUS_NEO4J_USER=neo4j
NEXUS_NEO4J_PASSWORD=yourpassword

# Redis (BullMQ + session)
NEXUS_REDIS_URL=redis://localhost:6379

# JWT Authentication
NEXUS_JWT_SECRET=replace_with_32+_random_chars
NEXUS_JWT_REFRESH_SECRET=replace_with_different_32+_random_chars

# TOTP 2FA (AES-256-GCM encryption key for stored TOTP secrets)
NEXUS_TOTP_ENCRYPTION_KEY=replace_with_32_byte_hex_key

# Local AI Services
NEXUS_OLLAMA_BASE_URL=http://localhost:11434
NEXUS_WHISPER_BASE_URL=http://localhost:9000

# External APIs
NEXUS_OPEN_FOOD_FACTS_BASE_URL=https://world.openfoodfacts.org
```

### `tsconfig.base.json` — Shared Config

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "paths": {
      "@nexus/types": ["./packages/types/src/index.ts"]
    }
  }
}
```

**Note:** `paths` in `tsconfig.base.json` uses a relative path — each app's own `tsconfig.json` adjusts the relative path as needed.

### `apps/web` Dependencies

```bash
pnpm add @tanstack/vue-query pinia vue-router axios vue-i18n d3 @types/d3 tailwindcss autoprefixer postcss
```

### `apps/mobile` Dependencies

```bash
pnpm add @tanstack/react-query zustand axios expo-secure-store expo-file-system
pnpm add @nozbe/watermelondb @nozbe/with-observables
pnpm add @react-native-community/netinfo
```

### Naming & Convention Rules (enforce from the start)

- **Files:** kebab-case everywhere EXCEPT Vue components (`PascalCase.vue`) and RN components (`PascalCase.tsx`)
- **Env vars:** always `NEXUS_` prefix + `SCREAMING_SNAKE_CASE`
- **UUIDs:** `crypto.randomUUID()` everywhere — never the `uuid` npm package
- **Null vs undefined:** API and type definitions use `field: T | null`, never `field?: T` for optional absent values
- **ISO 8601 UTC:** all timestamps stored/transmitted as ISO strings (e.g. `"2026-06-23T10:00:00.000Z"`)

### Project Structure Notes

- **Do NOT create** `apps/api/src/main.ts`, `app.ts`, routes, services, or workers in this story — that is Story 1.2+ scope. Only the scaffold: `package.json`, `tsconfig.json`, `Dockerfile`, `prisma/schema.prisma`, and `src/config/env.ts` stub.
- **Do NOT implement** any Pinia stores, composables, Vue views, or React Native screens — scaffold only (`main.ts`, `App.vue`/root layout) from Vite template.
- `apps/api/src/config/env.ts` in this story should only stub the env validation skeleton — full implementation in Story 1.2.
- The `tailwind.config.ts` design tokens (full NEXUS color palette) are implemented in Story 1.4; in this story just ensure Tailwind is configured and compiles.
- Do NOT add `Note`, `Dream`, `Habit`, or other Prisma models — only `User` is in scope for this migration.

### References

- [Source: architecture.md#Starter Template Evaluation] — Initialization commands and rationale for not using opinionated starters
- [Source: architecture.md#Core Architectural Decisions] — pnpm, strict TypeScript, BullMQ on Redis rationale
- [Source: architecture.md#Project Structure & Boundaries] — Complete canonical directory tree
- [Source: architecture.md#Naming Patterns] — All naming conventions
- [Source: architecture.md#Infrastructure & Deployment] — Docker Compose service table, env var list
- [Source: architecture.md#Data Architecture] — Prisma model names, UUID strategy, timestamp format
- [Source: epics.md#Story 1.1] — User story statement and all 6 acceptance criteria
- [Source: epics.md#Requirements Inventory — Additional Requirements] — ARCH-1 through ARCH-11

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log References

| # | Issue | Resolution |
|---|-------|------------|
| 1 | Vite 8 scaffold (`pnpm create vite@latest --template vue-ts`) generated vanilla TS template instead of Vue 3 | Replaced package.json with correct Vue 3 deps (`vue`, `@vitejs/plugin-vue`, `vue-tsc`, `vite@^5`); created proper App.vue, main.ts, vite.config.ts manually |
| 2 | `@typescript-eslint/eslint-plugin@^7` conflicts with ESLint v9 (requires ESLint ^8) | Upgraded to `@typescript-eslint/eslint-plugin@^8` and `@typescript-eslint/parser@^8` which support ESLint v9 flat config |
| 3 | `apps/api/tsconfig.json` had `rootDir: "./src"` which rejected cross-package imports from `@nexus/types` | Removed `rootDir` from api tsconfig; `tsc --noEmit` doesn't require rootDir for type-check-only builds |
| 4 | Docker not installed in WSL2 environment; `prisma migrate dev` and `docker compose up -d` cannot be run | Resolved in a later session once Docker was installed — see entries 5-8 below |
| 5 | `apps/api/src/main.ts` did not exist (out of scope per Dev Notes) but `Dockerfile`'s `CMD ["node", "dist/main.js"]` required it, and `apps/api/package.json`'s `build` script was `tsc --noEmit` (emits nothing) | User approved adding a minimal Fastify stub (`main.ts`, `/health` route only, no business logic) and changing `build` to plain `tsc`, so AC2's container healthcheck is genuinely verifiable without pulling Story 1.2 scope forward |
| 6 | `tsc` infers `rootDir` as the common ancestor of all compiled files; since `apps/api/tsconfig.json` maps `@nexus/types` to `packages/types/src/index.ts`, that ancestor becomes the monorepo root, so build output lands at `dist/apps/api/src/main.js` instead of `dist/main.js` | Pointed `Dockerfile` `CMD` and `package.json` `start` at the real emitted path rather than restructuring the shared-types build pipeline |
| 7 | `api` container crashed with `ERR_MODULE_NOT_FOUND: fastify` — pnpm's `node_modules` entries are relative symlinks into the root `.pnpm` store, and the runner stage flattened `apps/api/node_modules` into `/app/node_modules`, breaking every relative symlink target | Runner stage now copies `node_modules` (root) and `apps/api/node_modules` preserving the exact relative nesting from the build stage, so Node's ascending module resolution finds the store correctly |
| 8 | `api` and `web`/`nginx` Dockerfiles omitted `pnpm-lock.yaml` from the `deps` stage `COPY`, so `pnpm install --frozen-lockfile` failed with `ERR_PNPM_NO_LOCKFILE`; separately, `api`'s healthcheck (`wget http://localhost:3001/health`) failed because the container's `/etc/hosts` resolves `localhost` to `::1` first and Fastify only binds IPv4 `0.0.0.0` | Added `pnpm-lock.yaml` to both Dockerfiles' `COPY`; changed the healthcheck to `http://127.0.0.1:3001/health`. Also added missing healthchecks for `web` and `nginx` (absent from the original compose file despite AC2 requiring all 7 containers to pass health checks) and made `web`/`nginx` `depends_on` wait for `service_healthy` instead of just container start |

### Completion Notes List

**Tasks 1, 2, 4, 5, 7 — COMPLETE:**
- Monorepo root scaffold created: `package.json` (pnpm workspaces), `pnpm-workspace.yaml`, `tsconfig.base.json` (strict + paths), `.nvmrc` (Node 20), `eslint.config.js` (flat ESLint v9), `.prettierrc`, `.gitignore`
- `packages/types` fully typed with all domain entities (User, Note, Dream, Habit, HabitLog, MealEntry, WorkoutLog, ExerciseSet, Event), API envelope (`ApiResponse<T>`, `ApiError`), all DTOs, sync types, BullMQ job payloads, and enums — `pnpm build` passes
- `apps/web` (Vue 3 + Vite 5 + TanStack Query + Pinia + Vue Router + vue-i18n + Axios + D3 + Tailwind) — `pnpm build` passes with 0 TS errors
- `apps/mobile` (Expo 56 + React Native 0.85.3 + TanStack Query + Zustand + Axios + expo-secure-store + expo-file-system + WatermelonDB) — `tsc --noEmit` passes
- Workspace integration verified: `pnpm install` from root resolves all deps; all 3 apps import `@nexus/types` without TS errors; strict mode active

**Tasks 3 and 6 — RUNTIME VERIFICATION COMPLETE:**
- `prisma migrate dev --name init` run successfully against the `postgres` container — migration `20260717082050_init` created, `User` table confirmed present in the database.
- `docker compose up -d` starts all 7 containers (postgres, neo4j, redis, whisper, api, web, nginx); all reach `healthy` within ~51s (verified across a full `down` → `up -d` cycle, well under the 60s AC2 threshold).
- Fixing this required several small corrections to the scaffold beyond the story's original file list — see Debug Log entries 5-8: a minimal Fastify stub (`apps/api/src/main.ts`, `/health` route only) plus a `build` script fix, a `Dockerfile` output-path fix, a pnpm symlink-preserving `COPY` layout in the `api` runner stage, missing `pnpm-lock.yaml` in two Dockerfiles, an IPv4-vs-IPv6 healthcheck fix, and missing healthchecks for `web`/`nginx`.
- `pnpm -r typecheck` passes across all 4 workspace projects with no regressions from these fixes.

### File List

apps/api/Dockerfile
apps/api/package.json
apps/api/prisma/schema.prisma
apps/api/prisma/migrations/20260717082050_init/migration.sql
apps/api/prisma/migrations/migration_lock.toml
apps/api/src/config/env.ts
apps/api/src/main.ts
apps/api/tsconfig.json
apps/mobile/App.tsx
apps/mobile/package.json
apps/mobile/tsconfig.json
apps/web/Dockerfile
apps/web/index.html
apps/web/package.json
apps/web/postcss.config.js
apps/web/src/App.vue
apps/web/src/main.ts
apps/web/src/style.css
apps/web/tailwind.config.ts
apps/web/tsconfig.json
apps/web/tsconfig.node.json
apps/web/vite.config.ts
infrastructure/docker-compose.dev.yml
infrastructure/docker-compose.yml
infrastructure/nginx/nginx.conf
infrastructure/scripts/start.sh
package.json
packages/types/package.json
packages/types/src/api.ts
packages/types/src/entities.ts
packages/types/src/enums.ts
packages/types/src/index.ts
packages/types/src/jobs.ts
packages/types/src/sync.ts
packages/types/tsconfig.json
pnpm-workspace.yaml
tsconfig.base.json
.env.example
.gitignore
.nvmrc
.prettierrc
eslint.config.js

### Change Log

- 2026-06-23: Story 1.1 implemented — monorepo scaffold, packages/types, apps/api skeleton, apps/web (Vue 3 + Vite), apps/mobile (Expo 56), Docker Compose infrastructure, workspace integration verified. Runtime Docker verification pending (docker compose up -d, prisma migrate dev).
- 2026-07-17: Completed runtime verification for Tasks 3 and 6. Added minimal `apps/api/src/main.ts` Fastify stub (health check only) and fixed `apps/api`'s broken `build` script (`tsc --noEmit` → `tsc`) to unblock AC2. Fixed `Dockerfile` output paths, pnpm symlink layout in the `api` runner stage, missing `pnpm-lock.yaml` in `api`/`web` Dockerfiles, IPv4/IPv6 healthcheck mismatch, and added missing `web`/`nginx` healthchecks. Ran `prisma migrate dev --name init` (migration `20260717082050_init`, `User` table confirmed) and verified all 7 containers reach healthy within ~51s. `pnpm -r typecheck` passes with no regressions. Status → review.
