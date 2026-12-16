---
baseline_commit: 8d59ad2d3379f10f57f10f75cceacfd4055242c1
---

# Story 4.1: Dream API and Prisma Dream model

Status: done

## Story

As Mel,
I want full CRUD operations for dreams with structured fields and full-text search,
So that my dream journal is reliably stored and searchable.

## Acceptance Criteria

1. **Given** `POST /api/v1/dreams` with `{ title, narrative, emotions, symbols, clarityRating }`, **when** created, **then** `{ data: { id, title, narrative, emotions, symbols, clarityRating, createdAt }, error: null }` is returned, all fields are stored in PostgreSQL, and a `generate-embeddings` BullMQ job is enqueued.
2. **Given** all fields except `narrative` are optional, **when** `POST /api/v1/dreams` is called with only `{ narrative: "I was flying…" }`, **then** the dream is created with `title: null`, `emotions: []`, `symbols: []`, `clarityRating: null`.
3. **Given** `GET /api/v1/dreams?q=bridge`, **when** called, **then** dreams where `title` or `narrative` contains "bridge" are returned within 1 second for up to 500 dreams.
4. **Given** `GET /api/v1/dreams?emotion=Fear`, **when** called, **then** only dreams tagged with emotion "Fear" are returned.
5. **Given** `DELETE /api/v1/dreams/:id`, **when** called, **then** the dream is hard-deleted from PostgreSQL and a `delete-graph-node` job is enqueued for Neo4j cleanup.

## Tasks / Subtasks

- [x] Task 1 — Prisma `Dream` model (AC: 1, 2)
  - [x] **UPDATE** `apps/api/prisma/schema.prisma` — add `model Dream` mirroring `Note`'s shape (`id`, `userId`/`user` relation with `onDelete: Cascade`, `embedding Float[] @default([])`, `createdAt`/`updatedAt`, `@@index([userId])`), plus this story's own fields: `title String?`, `narrative String`, `emotions String[] @default([])`, `symbols String[] @default([])`, `clarityRating Int?`. Add `dreams Dream[]` to `User`
  - [x] Run `pnpm --filter @nexus/api exec prisma migrate dev --name add_dream_model` against the shared dev Postgres container (`NEXUS_DATABASE_URL` in `.env` already points at `localhost:5432`)
- [x] Task 2 — `dream-schema.ts` validation (AC: 1, 2)
  - [x] Create `apps/api/src/schemas/dream-schema.ts` — reuse `note-schema.ts`'s `NUL_CHAR`/`LONE_SURROGATE` guard for `narrative` (same 10,000-char cap as `Note.content`). `createDreamSchema`: `title` optional trimmed string (nullable-if-empty → treat empty string as `undefined`/omitted, not stored as `""`), `narrative` required (same validation as Note's `content`), `emotions`/`symbols` optional `string[]` defaulting to `[]`, `clarityRating` optional `z.number().int().min(1).max(5)`. `updateDreamSchema` identical shape
- [x] Task 3 — `dream-service.ts` (AC: 1–5)
  - [x] Create `apps/api/src/services/dream-service.ts` mirroring `note-service.ts`'s exact structure: `toApiDream` (Date → ISO string), `findOwnedOrThrow` (404 `DREAM_NOT_FOUND`), `isRecordNotFound`/`runMutationOrNotFound`, `enqueueOrLog`
  - [x] `create` — enqueues `generate-embeddings` (`entityType: 'dream'`) and `sync-graph-node` (`operation: 'upsert'`), same as Notes
  - [x] `list(fastify, userId, { q, emotion })` — Prisma `findMany` with `where: { userId, AND: [q ? { OR: [{ title: { contains: q, mode: 'insensitive' } }, { narrative: { contains: q, mode: 'insensitive' } }] } : {}, emotion ? { emotions: { has: emotion } } : {}] }`, `orderBy: { createdAt: 'desc' }`
  - [x] `get`, `update` (re-enqueues embeddings/graph jobs same as Notes' edit-invalidates-embedding rationale), `deleteDream` (enqueues `delete-graph-node`)
- [x] Task 4 — Routes (AC: 1–5)
  - [x] Create `apps/api/src/routes/dreams/{create,list,get,update,delete,index}.ts` — byte-for-byte structural mirror of `routes/notes/*.ts` (same `preHandler: [fastify.authenticate]`, same `{ data, error: null }` envelope). `list.ts` reads `req.query.q` and `req.query.emotion` (both optional strings) and passes them through
  - [x] **UPDATE** `apps/api/src/app.ts` — `fastify.register(dreamsRoutes, { prefix: '/api/v1/dreams' })` alongside the existing `notesRoutes` registration
- [x] Task 5 — Tests (AC: 1–5)
  - [x] Create `apps/api/src/services/dream-service.test.ts` mirroring `note-service.test.ts`'s fake-Prisma-fastify pattern, covering: AC1 (job payloads), AC2 (defaults when only `narrative` given), AC3 (`q` filters title/narrative case-insensitively), AC4 (`emotion` filters via `emotions.has`), AC5 (`delete-graph-node` payload), plus the same cross-user 404 guard tests Notes has for `get`/`update`/`deleteDream`
- [x] Task 6 — Verify (AC: 1–5)
  - [x] `pnpm --filter @nexus/api typecheck`, `pnpm --filter @nexus/api test`, `pnpm --filter @nexus/api build` — no errors, no regressions to the Notes suite
  - [x] Confirm the migration applied cleanly against the running dev Postgres container and `prisma generate` output (`@prisma/client`) includes the new `Dream` model

## Dev Notes

### This is a structural clone of Story 2.1 (Note API) — deviations only where Dreams genuinely differ

Every architectural decision here (service-layer 404 pattern, `enqueueOrLog` isolating BullMQ failures from the write path, `{ data, error: null }` envelope, route-per-file structure, Prisma `Date`→ISO conversion at the service boundary) already exists and is proven in `note-service.ts` / `routes/notes/*`. Do not redesign; copy the pattern and adapt field names. The only real deltas:
- Two query params on `list` (`q`, `emotion`) where Notes' `list` takes none.
- `narrative` is the required field (Notes' equivalent is `content`); `title`/`emotions`/`symbols`/`clarityRating` are all optional with the defaults in AC2.
- No `pendingTranscription`/`language`/`tags` fields — Dreams has no auto-tagging (`tagger-service.ts` is Notes-only, not reused here; `emotions`/`symbols` are user-entered, not inferred).

### Custom emotions need no new table

Story 4.3's "custom emotion persists across sessions" requirement does **not** require a `CustomEmotion` model or endpoint. `emotions` is stored as a plain `String[]` per dream; the web/mobile emotion picker (Story 4.3/4.5) derives its full preset list as `DEFAULT_EMOTIONS ∪ (distinct emotions across the user's already-fetched dreams)`, entirely client-side. This story's API surface does not need to change to support that — noted here so Story 4.1 isn't mistakenly scoped to include it.

### `emotions.has` for the AC4 filter

Prisma's `has` operator on a `String[]` column (`emotions: { has: emotion }`) compiles to Postgres' `@>` / array-contains — exact-match on one array element, which is exactly AC4's "tagged with emotion 'Fear'" wording. Do not use `hasSome` (accepts an array, wrong shape for a single query param) or `contains` (that's the string-search operator, already used for `q` on `title`/`narrative`, not applicable to array columns).

### Project Structure Notes

New files:
```
apps/api/src/schemas/dream-schema.ts
apps/api/src/services/dream-service.ts
apps/api/src/services/dream-service.test.ts
apps/api/src/routes/dreams/create.ts
apps/api/src/routes/dreams/list.ts
apps/api/src/routes/dreams/get.ts
apps/api/src/routes/dreams/update.ts
apps/api/src/routes/dreams/delete.ts
apps/api/src/routes/dreams/index.ts
apps/api/prisma/migrations/<timestamp>_add_dream_model/migration.sql (generated)
```
Modified: `apps/api/prisma/schema.prisma` (new `Dream` model, `User.dreams`), `apps/api/src/app.ts` (route registration).

`packages/types/src/entities.ts` already exports a `Dream` interface (added in Story 1.1's shared-types scaffold) — reuse it verbatim in `toApiDream`'s return type, do not redefine it.

### References

- [Source: epics.md#Story 4.1] — user story statement and all 5 acceptance criteria (verbatim)
- [Source: apps/api/src/services/note-service.ts] — exact pattern this story clones (404 handling, job enqueueing, Date→ISO conversion)
- [Source: apps/api/src/schemas/note-schema.ts] — validation pattern for the narrative field (NUL/surrogate guard, length cap)
- [Source: apps/api/src/routes/notes/*.ts] — route file structure
- [Source: packages/types/src/entities.ts#Dream] — the pre-existing shared type this story's API contract must satisfy
- [Source: packages/types/src/jobs.ts] — `GenerateEmbeddingsJob`/`SyncGraphNodeJob` already type `entityType` as `'note' | 'dream'`, no changes needed there
- [Source: architecture.md#Data Model] — `Dream.embedding Float[]`, multi-database coordination (Postgres + BullMQ → Neo4j)
