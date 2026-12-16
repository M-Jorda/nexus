# Addendum — NEXUS PRD

*Technical depth and implementation context that informs downstream architecture but does not belong in the PRD itself. Sourced from NEXUS_project.md (2026-06-18).*

---

## Technical Stack

### Backend
- Runtime: Node.js
- Framework: Fastify (native schema validation, higher throughput than Express)
- ORM: Prisma (PostgreSQL)
- Auth: JWT (access token 15 min + refresh token 7 days) + TOTP 2FA
- Validation: Zod
- File uploads: Multer

### Databases
- **PostgreSQL**: structured data (users, habits, nutrition, logs, events)
- **Neo4j**: graph storage for Idea Graph Nodes and Edges
- **Redis**: session cache, rate limiting

### AI / ML Layer *(amended 2026-09-25)*
- LLM: **Gemini API** (free tier, EEA data terms) — chat model configurable via `NEXUS_GEMINI_CHAT_MODEL` (Flash-Lite family by default); replaces Ollama (sprint-change-proposal-2026-09-24-gemini.md)
- Embedding model: `gemini-embedding-2`, 768 dims (`NEXUS_GEMINI_EMBEDDING_MODEL` / `_DIMS`); endpoint `generativelanguage.googleapis.com/v1beta`, header `x-goog-api-key`; key only in `.env` (`NEXUS_GEMINI_API_KEY`)
- STT: Whisper (OpenAI open-source, self-hosted on PC)
- RAG chat: existing `rag-service` → `llm-chat-service`, now on Gemini; called only from BullMQ workers, 429/5xx retried with backoff
- AI sorting (FR-33): a worker after transcription; one Gemini call returns structured Items (JSON) that the API validates before writing; every write is recorded in the AI Activity Log with enough state to undo (FR-42)

### Frontend — Web
- Framework: Vue.js 3 + Vite
- UI: Tailwind CSS
- Graph visualisation: D3.js
- Charts: Chart.js
- State: Pinia
- HTTP: Axios + TanStack Query

### Frontend — Mobile
- Framework: React Native + Expo
- Navigation: Expo Router
- STT: expo-speech / react-native-voice
- Widgets: Expo Widgets (iOS)
- Notifications: Expo Notifications (deferred to V2)

### Infrastructure (V1 — Local)
- Host: Mel's PC (Ubuntu or equivalent)
- Reverse proxy: Nginx (local)
- Process manager: PM2
- Containers: Docker + Docker Compose
- CI/CD: local scripts only in V1 (GitHub Actions for VPS deployment deferred to V2)

---

## Data Model (Simplified)

```
User
├── id, email, passwordHash, totpSecret
├── createdAt, lastLoginAt
└── preferences (language, calorie targets, etc.)

Note
├── id, userId, content, type (thought/reflection/dream/etc.)
├── tags[], language, createdAt
└── embeddings (vector for graph edge detection)

Dream
├── id, userId, title, narrative
├── emotions[], symbols[], clarity (1–5)
└── createdAt

Habit
├── id, userId, name, frequency, colour, icon
└── HabitLog (habitId, date, completed, notes)

NutritionLog
├── id, userId, date
└── MealEntry (food, calories, protein, carbs, fat, mealType, quantity, unit)

WorkoutLog
├── id, userId, date, name
└── ExerciseSet (exercise, sets, reps, weight, duration, notes)

Event
├── id, userId, title, date, startTime, endTime, description, allDay
└── createdAt

GraphNode (Neo4j)
├── id, type, label, userId
└── Relation → CONNECTED_TO (similarity score), SIMILAR_TO, REFERENCED_IN

Person
├── id, userId, name, photoUrl (nullable)
├── relationType (nullable), note (nullable)
├── links Json (nullable)   // { phone?, email?, github?, linkedin?, website? }
└── createdAt, updatedAt

Mention
├── id, personId, entryType ('note' | 'dream' | 'event'), entryId
└── createdAt
// Generic join table — many-to-many between Person and any Entry type
```

---

## API Surface (V1 — Reference)

```
POST   /api/v1/auth/register
POST   /api/v1/auth/login
POST   /api/v1/auth/refresh
POST   /api/v1/auth/2fa/setup
POST   /api/v1/auth/2fa/verify

GET    /api/v1/notes
POST   /api/v1/notes
GET    /api/v1/notes/:id
PUT    /api/v1/notes/:id
DELETE /api/v1/notes/:id

GET    /api/v1/dreams
POST   /api/v1/dreams
GET    /api/v1/dreams/:id
PUT    /api/v1/dreams/:id
DELETE /api/v1/dreams/:id

GET    /api/v1/habits
POST   /api/v1/habits
PUT    /api/v1/habits/:id
POST   /api/v1/habits/:id/log

GET    /api/v1/events
POST   /api/v1/events
PUT    /api/v1/events/:id
DELETE /api/v1/events/:id

GET    /api/v1/nutrition/logs
POST   /api/v1/nutrition/entries
DELETE /api/v1/nutrition/entries/:id

GET    /api/v1/workouts
POST   /api/v1/workouts
PUT    /api/v1/workouts/:id

GET    /api/v1/nutrition/search?q=
GET    /api/v1/nutrition/barcode/:code

POST   /api/v1/ai/transcribe
GET    /api/v1/graph/nodes
GET    /api/v1/dashboard/summary

POST   /api/v1/sync          (mobile → PC sync endpoint)

GET    /api/v1/people
POST   /api/v1/people
GET    /api/v1/people/:id
PUT    /api/v1/people/:id
DELETE /api/v1/people/:id
GET    /api/v1/people/:id/mentions
POST   /api/v1/mentions
DELETE /api/v1/mentions/:id
```

---

## Monorepo Structure

```
nexus/
├── apps/
│   ├── api/              # Backend Fastify
│   │   ├── src/
│   │   │   ├── routes/   # notes, habits, nutrition, dreams, events, auth, ai, sync
│   │   │   ├── services/
│   │   │   ├── plugins/  # auth, db, redis
│   │   │   └── schemas/  # Zod schemas
│   │   └── prisma/
│   ├── web/              # Frontend Vue.js 3
│   │   └── src/
│   │       ├── views/
│   │       ├── components/
│   │       ├── stores/   # Pinia
│   │       └── composables/
│   └── mobile/           # React Native + Expo
│       └── src/
│           ├── screens/
│           ├── components/
│           ├── hooks/
│           └── offline/  # local storage + sync queue
├── packages/
│   └── types/            # Shared TypeScript types
├── infrastructure/
│   ├── docker-compose.yml
│   ├── nginx/
│   └── scripts/
└── .env.example
```

---

## Code Conventions

- TypeScript strict mode throughout
- ESLint + Prettier
- Conventional Commits (`feat:`, `fix:`, `chore:`)
- Branch model: `main` → `dev` → `feature/xxx`
- Env vars prefixed `NEXUS_`
- API versioned at `/api/v1/`
- Unified error format: `{ error: string, code: string, statusCode: number }`

---

## Options Considered

### Ingredient API
- **Open Food Facts** (selected assumption A-6): free, open-source, global barcode database, good French product coverage, no API key required.
- Edamam: good data quality but free tier is rate-limited and requires API key.
- FatSecret: freemium, requires OAuth, weaker open-source posture.

### Mobile sync discovery (backend location)
- **Manual local IP** (selected assumption A-7): simplest V1 approach, one-time setup.
- mDNS / Bonjour: more elegant but adds complexity and inconsistent support across Android.
- Tailscale / VPN overlay: best long-term solution (works outside home network) — candidate for V1.5.

### Capture access (FR-32) — options considered
From the brief addendum A (`briefs/brief-NEXUS-2026-09-25/addendum.md`): a custom always-listening wake word ("Ok NEXUS") is **rejected** — continuous microphone service, battery drain, Android background-microphone restrictions (foreground service + permanent indicator), unreliable outdoors. **Retained:** Quick Settings tile, one-press widget, app shortcut. **To verify on device:** "Ok Google" opening the app shortcut; HyperOS gesture. **Later:** watch dictation (closed platforms).

### Dev Digest source (FR-43, OQ-4)
Preferred: Mel's scheduled Claude task also `POST`s the five articles to an authenticated NEXUS endpoint with a dedicated token — no mailbox access. Works directly if the task runs on the PC; from the cloud only if the API is exposed. Fallbacks: server-side read-only mailbox access filtered on the sender (IMAP / Gmail API), a forwarding rule, or the digest's web/RSS equivalent.

### Graded autonomy — action classes (FR-42)
Autonomous: classify, rewrite (copy), link, create Task / Person / Place / card, attach a fact, propose a recipe draft. Ask first: delete anything; modify meals, workouts, weigh-ins, Events; merge Persons; overwrite a field Mel wrote. Autonomy can be widened per action type later, once trusted.
