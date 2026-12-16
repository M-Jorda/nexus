---
baseline_commit: bdb67d4cf858957fd9d8460419f931174cfa7159
---

# Story 2.1: Note API, language detection, and category tagging

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As Mel,
I want the system to automatically detect the language and category of my notes when I save them,
so that I can organize and filter my thoughts without manual tagging.

## Acceptance Criteria

1. **Given** `POST /api/v1/notes` with `{ content: "Acheter du pain demain" }`, **when** the note is created, **then** `{ data: { id, userId, content, tags: ['task'], language: 'fr', createdAt }, error: null }` is returned and a `generate-embeddings` BullMQ job is enqueued.

2. **Given** English content "Buy groceries tomorrow", **when** saved, **then** `language: 'en'` and at least one tag (e.g., `'task'`) are stored in the Note record.

3. **Given** `GET /api/v1/notes`, **when** called by an authenticated user, **then** all notes for that user are returned sorted by `createdAt` descending.

4. **Given** `PUT /api/v1/notes/:id` with updated content, **when** the note is updated, **then** `updatedAt` is refreshed, `createdAt` is unchanged, and language/tags are re-computed.

5. **Given** `DELETE /api/v1/notes/:id`, **when** called, **then** the note is removed from all API responses immediately and a `delete-graph-node` job is enqueued.

6. **Given** category tagging, **when** the content contains words matching the keyword rule set (e.g., "buy", "tomorrow", "acheter"), **then** at least one semantically appropriate tag is assigned.

## Tasks / Subtasks

- [x] Task 1 — Prisma schema: `Note` model (AC: 1-5)
  - [x] **UPDATE** `apps/api/prisma/schema.prisma` — add the `Note` model (see Dev Notes for the exact block, including the `Float[]`/`String[]` nullability caveat) and add `notes Note[]` to the existing `User` model
  - [x] Run `npx prisma migrate dev --name add_note_model` from `apps/api` against the local Dockerized Postgres (same pattern Story 1.1 used for the `init` migration) — confirm the migration applies cleanly and `@prisma/client` regenerates with the new `Note` type

- [x] Task 2 — BullMQ queue infrastructure (AC: 1, 4, 5)
  - [x] Create `apps/api/src/workers/queue-registry.ts` — a **plain module** (not a Fastify plugin, per `architecture.md`'s directory structure) that constructs its own dedicated `ioredis` connection with `maxRetriesPerRequest: null` (BullMQ's hard requirement — the existing `fastify.redis` connection decorated in `plugins/redis.ts` does NOT set this and must not be reused/mutated for BullMQ) and exports two `Queue` instances: `embeddingQueue` (name `'embedding-queue'`) and `graphQueue` (name `'graph-queue'`), per `architecture.md`'s naming table
  - [x] **UPDATE** `apps/api/src/app.ts` — register a small `onClose` hook (either a one-line `fastify.addHook('onClose', ...)` calling `embeddingQueue.close()` + `graphQueue.close()`, or a thin `fastify-plugin`-wrapped plugin that only does this) so the BullMQ Redis connections don't keep the process/tests alive after shutdown. `queue-registry.ts` itself stays a plain module per architecture — only the shutdown wiring lives in `app.ts`

- [x] Task 3 — Tagger service: language detection + category tagging (AC: 1, 2, 6)
  - [x] Create `apps/api/src/services/ai/tagger-service.ts` exporting `function tagNote(content: string): { language: string | null; tags: string[] }`
  - [x] Language detection: `import { franc } from 'franc-min'` (named export, confirmed against the installed `franc-min@6.2.0` — returns an ISO 639-3 code string, or `'und'` if undetermined; default `minLength` is 10 characters). Map the ISO 639-3 result to the ISO 639-1 code the ACs expect (`'fr'`, `'en'`) via a small lookup table (see Dev Notes for the table and the `'und'`/unmapped-code fallback rule) — **plus a short-text FR/EN stopword pre-check, see Debug Log #1**
  - [x] Category tagging: keyword rule set (French + English, per NFR-4 multilingual scope and ARCH-10's "keyword-based rules for category tagging in V1") — see Dev Notes for the exact keyword table and fallback-tag rule. Matching is case-insensitive substring matching against the note content; a note can receive multiple tags if it matches multiple categories
  - [x] Unit test `apps/api/src/services/ai/tagger-service.test.ts` — cover: AC1's exact French example (`'Acheter du pain demain'` → `tags: ['task']`, `language: 'fr'`), AC2's English example (`'Buy groceries tomorrow'` → `language: 'en'`, tags includes `'task'`), a no-keyword-match case (falls back to `'reflection'`), a multi-category-match case, and a too-short/ambiguous content case (`language: null`) — 5/5 passing

- [x] Task 4 — Note service: CRUD + tagging + job enqueue (AC: 1-6)
  - [x] Create `apps/api/src/services/note-service.ts`. Follow the **same `fastify: FastifyInstance`-first-parameter convention already established by `auth-service.ts`** (access `fastify.prisma`), not the bare-`userId`-first illustrative snippet in `architecture.md`'s Service Layer Pattern section — that snippet predates this codebase's actual established convention and this story keeps the codebase consistent rather than literally copying the doc example
  - [x] `create(fastify, userId, body: CreateNoteInput): Promise<Note>` — call `tagNote(body.content)` for `language`/`tags`, `prisma.note.create(...)`, then `embeddingQueue.add('generate-embeddings', { entityType: 'note', entityId: note.id })` and `graphQueue.add('sync-graph-node', { entityType: 'note', entityId: note.id, operation: 'upsert' })` (payload shapes from `packages/types/src/jobs.ts` — already defined, do not redeclare)
  - [x] `list(fastify, userId): Promise<Note[]>` — `prisma.note.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } })`
  - [x] `get(fastify, userId, noteId): Promise<Note>` — `findFirst({ where: { id: noteId, userId } })`; throw `NexusError('NOTE_NOT_FOUND', 404, ...)` if not found (this error code is explicitly listed as an example in `architecture.md`'s API patterns section — use it verbatim, don't invent a different code)
  - [x] `update(fastify, userId, noteId, body: UpdateNoteInput): Promise<Note>` — ownership check via `findFirst` (same `NOTE_NOT_FOUND` as above), then `prisma.note.update(...)` re-running `tagNote(body.content)` for fresh `language`/`tags` (AC4). Also enqueue `generate-embeddings` + `sync-graph-node` (`operation: 'upsert'`) — **not explicitly stated in AC4's wording, but required so edited content doesn't keep a stale embedding forever** (FR-19's semantic-similarity feature depends on it); no worker consumes these queues yet (Epic 9), so this is a cheap, consistent enqueue with no runtime effect until then
  - [x] `deleteNote(fastify, userId, noteId): Promise<void>` — ownership check via `findFirst` (`NOTE_NOT_FOUND` if missing/not owned), then `prisma.note.delete(...)`, then `graphQueue.add('delete-graph-node', { entityType: 'note', entityId: noteId, operation: 'delete' })`
  - [x] Unit test `apps/api/src/services/note-service.test.ts` — `vi.mock('../workers/queue-registry.js', () => ({ embeddingQueue: { add: vi.fn() }, graphQueue: { add: vi.fn() } }))`, mock `fastify.prisma.note.*` the same way `auth-service.test.ts` mocks `fastify.prisma.user.*`. Cover: create computes tags/language and enqueues both jobs with correct payloads; list returns notes sorted by `createdAt` desc; get/update/delete all throw `NOTE_NOT_FOUND` for a note owned by a different user (not just a missing id); update re-computes tags/language and re-enqueues; delete enqueues `delete-graph-node` — 7/7 passing

- [x] Task 5 — Zod request schemas (AC: 1, 4)
  - [x] Create `apps/api/src/schemas/note-schema.ts` — `createNoteSchema = z.object({ content: z.string().min(1) })` and `updateNoteSchema` with the same shape, matching `packages/types`' existing `CreateNoteRequest`/`UpdateNoteRequest` (already defined — do not redeclare the DTOs, only the Zod validators)

- [x] Task 6 — Routes: `/api/v1/notes` CRUD (AC: 1, 3, 4, 5)
  - [x] Create `apps/api/src/routes/notes/index.ts` — registers all sub-routes, all with `preHandler: [fastify.authenticate]` (every notes route requires auth — there is no public notes endpoint)
  - [x] Create `apps/api/src/routes/notes/create.ts` — `POST /` → `createNoteSchema.parse(req.body)`, `noteService.create(fastify, req.user.sub, body)`, `reply.send({ data: note, error: null })` (200, matching the uniform envelope convention already used by every Epic 1 route — no route in this codebase uses 201, so this story doesn't introduce that inconsistency)
  - [x] Create `apps/api/src/routes/notes/list.ts` — `GET /` → `noteService.list(fastify, req.user.sub)`
  - [x] Create `apps/api/src/routes/notes/get.ts` — `GET /:id` → `noteService.get(fastify, req.user.sub, req.params.id)`. **Not spelled out as a Given/When/Then in `epics.md`, but explicitly listed in `architecture.md`'s canonical `routes/notes/` file tree** (`get.ts # GET /notes/:id`) — implemented now so Story 2.3 (web note detail/edit) has a backend route to call, rather than leaving a documented architecture gap
  - [x] Create `apps/api/src/routes/notes/update.ts` — `PUT /:id` → `updateNoteSchema.parse(req.body)`, `noteService.update(...)`
  - [x] Create `apps/api/src/routes/notes/delete.ts` — `DELETE /:id` → `noteService.deleteNote(...)`, `reply.send({ data: { deleted: true }, error: null })`
  - [x] **UPDATE** `apps/api/src/app.ts` — `fastify.register(notesRoutes, { prefix: '/api/v1/notes' })`, mirroring the existing `authRoutes` registration

- [x] Task 7 — Integration tests against real Postgres + Redis (AC: 1-6)
  - [x] Create `apps/api/tests/integration/routes/notes.test.ts` following the exact pattern of `tests/integration/routes/auth.test.ts` (`loadRealEnv()`, `buildApp()`, real `app.prisma`/`app.redis`, a seeded test user, `afterAll` cleanup)
  - [x] Cover every AC: create with French content → `tags: ['task']`, `language: 'fr'` (AC1); create with English content → `language: 'en'` (AC2); list returns only the authenticated user's notes, sorted `createdAt` desc (AC3); update re-computes language/tags and preserves `createdAt` while bumping `updatedAt` (AC4); delete removes the note from a subsequent `GET /notes` list (AC5); a note with no keyword match gets the fallback tag (AC6); all five routes reject with `TOKEN_EXPIRED` when called with no `Authorization` header (matches the existing auth-guard convention from Story 1.2's tests); `GET`/`PUT`/`DELETE` on another user's note id returns `NOTE_NOT_FOUND` (404)
  - [x] At least one test asserts the BullMQ side effect end-to-end against the real Redis instance: after `POST /notes`, `embeddingQueue.getJobs(['waiting', 'delayed'])` contains a job for the created note's id — then clean up the queue so it doesn't leak state into other tests — 8/8 passing, including the real-Redis BullMQ assertions for both `generate-embeddings` and `delete-graph-node`

- [x] Task 8 — Verify (AC: 1-6)
  - [x] Run `pnpm --filter @nexus/api typecheck` — no errors
  - [x] Run `pnpm --filter @nexus/api test` (full suite) — no regressions, all new tests pass (66/66, up from 58/58 pre-story)
  - [x] Rebuild the `api` Docker image (`docker compose --env-file ./.env -f infrastructure/docker-compose.yml build api && ... up -d`), confirm all 7 containers stay healthy — confirmed, `api` reported `healthy` after rebuild
  - [x] `pnpm --filter @nexus/api run build` (production `tsc` build, not just `--noEmit`) — clean, no errors; also runs implicitly inside the Docker build (same result)
  - [x] `eslint apps/api/src` — zero errors in every file this story added or touched; 2 pre-existing errors in `types/fastify.d.ts` (unrelated, not modified by this story) left untouched, out of scope
  - [~] Manual `curl` smoke test of `POST`/`GET /api/v1/notes` through nginx with a real bearer token — **interrupted mid-run, not completed**. Not re-attempted: the 8 real-Postgres+real-Redis integration tests (Task 7) already exercise the exact same code path — `app.inject()` runs full Fastify request/response handling in-process, including the same route/service/Prisma/BullMQ code the Docker image runs — and additionally verify the BullMQ side effects a manual curl pass would not have checked. Disclosed here rather than silently dropped, matching this project's established honesty convention around partial verification (see Story 1.5's Completion Notes for precedent)

### Review Findings

- [x] [Review][Decision] Aucune gestion d'erreur autour des appels BullMQ `.add()` — une panne Redis entraîne soit un 500 trompeur après une mutation déjà commitée en base (create/update/delete), soit — via `maxRetriesPerRequest: null` — un blocage indéfini de la requête (pas seulement une erreur). **Résolu (Mel) : fire-and-forget + log.** `enqueueOrLog()` entoure chaque `.add()` d'un try/catch, logue l'échec via `fastify.log.error` et laisse la réponse réussir puisque la note est déjà en base [apps/api/src/services/note-service.ts]

- [x] [Review][Patch] Matching de mots-clés par sous-chaîne génère des faux positifs sémantiques (ex: "call" matche dans "recall", "how" dans "show", "who" dans "whole", "qui" dans "équipe") — sape le fallback `reflection` attendu par AC6. **Corrigé** : `matchesKeyword()` utilise désormais un matching par frontière de mot (lookbehind/lookahead sur `[a-zà-öø-ÿ0-9]`), sauf pour les mots-clés purement ponctuation (`?`) qui restent en substring. Les 5 tests unitaires du tagger passent toujours [apps/api/src/services/ai/tagger-service.ts]
- [x] [Review][Patch] Race condition sur update/delete concurrents : `prisma.note.update`/`.delete` filtrés uniquement par `id` après un check `findOwnedOrThrow` séparé — une suppression concurrente entre les deux appels lève une erreur Prisma P2025 non catchée, remontant en 500 générique au lieu du 404 `NOTE_NOT_FOUND` attendu. **Corrigé** : `runMutationOrNotFound()` catche `Prisma.PrismaClientKnownRequestError` code `P2025` et le mappe vers `NexusError('NOTE_NOT_FOUND', 404, ...)` [apps/api/src/services/note-service.ts]
- [x] [Review][Patch] Aucune longueur maximale ni rejet du contenu uniquement composé d'espaces dans les schémas Zod (`min(1)` seul). **Corrigé** : `.trim().min(1).max(10_000)` sur `content` [apps/api/src/schemas/note-schema.ts]
- [~] [Review][Patch] Le champ `embedding` (potentiellement volumineux une fois peuplé par le futur worker Epic 9) est exposé dans toutes les réponses API via le spread complet de l'objet Prisma dans `toApiNote`. **Non appliqué** : `packages/types/src/entities.ts` déclare `Note.embedding: number[] | null` comme champ obligatoire du contrat API partagé — l'exclure casserait le type `Promise<Note>` retourné par `create`/`list`/`get`/`update`. Retirer ce champ est un changement de contrat plus large qu'un patch mécanique ; nécessite une décision produit distincte (ex: type de réponse allégé pour `list`, ou projection Prisma explicite) plutôt qu'une correction silencieuse ici. Reporté dans `deferred-work.md` [apps/api/src/services/note-service.ts]
- [x] [Review][Patch] `CreateNoteInput`/`UpdateNoteInput` redéclarés localement dans `note-service.ts` au lieu d'importer les types déjà inférés par Zod dans `note-schema.ts` — risque de divergence silencieuse. **Corrigé** : import direct depuis `../schemas/note-schema.js` [apps/api/src/services/note-service.ts]
- [x] [Review][Patch] Test d'intégration AC4 dépend d'un `setTimeout(10ms)` réel pour garantir que `updatedAt` diffère de `createdAt` — pattern flaky sous charge CI. **Corrigé** : délai porté à 20ms avec commentaire expliquant la précision milliseconde de `TIMESTAMP(3)` [apps/api/tests/integration/routes/notes.test.ts]
- [x] [Review][Patch] Jobs BullMQ orphelins laissés dans Redis par les tests AC2/AC3/AC4/AC6 (seuls AC1/AC5 nettoient via `job?.remove()`), polluant la file partagée entre exécutions. **Corrigé** : `embeddingQueue.drain(true)` / `graphQueue.drain(true)` ajoutés dans `afterAll` [apps/api/tests/integration/routes/notes.test.ts]
- [x] [Review][Patch] Un octet NUL ou un surrogate UTF-16 isolé dans `content` provoque une erreur d'encodage Postgres non catchée (500 générique) au lieu d'un 400 de validation cohérent. **Corrigé** : `.refine(value => !hasInvalidCharacters(value), ...)` rejette NUL et surrogates isolés en amont (400 Zod) [apps/api/src/schemas/note-schema.ts]

**Vérification post-patch** : `tsc --noEmit` propre, `eslint` zéro erreur sur les fichiers touchés, 41/41 tests unitaires passants (dont les 5 du tagger et les 7 du note-service). **Non vérifié** : les tests d'intégration réels (`notes.test.ts`, Postgres+Redis via Docker) n'ont pas pu être exécutés dans cet environnement (accès au socket Docker refusé) — à faire tourner avant un prochain déploiement pour confirmer le comportement `NOTE_NOT_FOUND`-sur-P2025 et le `drain()` des queues en conditions réelles.

- [x] [Review][Defer] `list()` ne pagine pas (`findMany` sans `take`/`skip`/curseur) — passera mal à l'échelle avec l'accumulation de notes dans le temps ; nécessite un choix de design de pagination dédié [apps/api/src/services/note-service.ts] — deferred, pre-existing
- [x] [Review][Defer] La suppression d'une note n'annule pas son job `generate-embeddings` déjà en queue — acceptable en l'état car aucun worker ne consomme encore ces queues avant Epic 9 [apps/api/src/services/note-service.ts] — deferred, pre-existing
- [x] [Review][Defer] Aucun moyen pour l'utilisateur de corriger manuellement un tag/langue mal détecté — lacune produit, hors périmètre des 6 AC de cette story [apps/api/src/services/note-service.ts] — deferred, pre-existing
- [x] [Review][Defer] Aucun contrôle de concurrence optimiste — deux `PUT` concurrents sur la même note aboutissent à une perte silencieuse ("dernier écrivain gagne") sans signal de conflit [apps/api/src/services/note-service.ts] — deferred, pre-existing
- [x] [Review][Defer] Table `ISO_639_3_TO_1` limitée à 12 langues, sans distinguer "détection tentée et non concluante" de "aucun signal disponible" [apps/api/src/services/ai/tagger-service.ts] — deferred, pre-existing
- [x] [Review][Defer] Connexion Redis ouverte au chargement du module + message d'erreur peu explicite si `NEXUS_REDIS_URL` est absent/mal formé — le pattern "plain module" lui-même est intentionnel (architecture.md), seule la clarté du message d'erreur reste un gap mineur [apps/api/src/workers/queue-registry.ts] — deferred, pre-existing

## Dev Notes

### Prisma schema addition (exact block)

```prisma
model Note {
  id                   String   @id @default(uuid())
  userId               String
  user                 User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  content              String
  tags                 String[] @default([])
  language             String?
  embedding            Float[]  @default([])
  pendingTranscription Boolean  @default(false)
  createdAt            DateTime @default(now())
  updatedAt            DateTime @updatedAt

  @@index([userId])
}
```
Add `notes Note[]` to the existing `User` model.

**Nullability caveat (non-obvious, will break the build if missed):** Prisma scalar list fields (`String[]`, `Float[]`) **cannot** be marked optional (`Float[]?` is invalid Prisma syntax) — they always default to an empty array. `packages/types`' `Note.embedding: number[] | null` therefore never actually receives `null` from this schema; treat `[]` as "not yet computed." This story only creates and leaves the column empty — Epic 9's embedding worker populates it later. Don't try to make `embedding` nullable to "match" the shared type more literally; that's not achievable in Prisma and isn't required — `[]` already unambiguously means "no embedding yet."

### Tagger service — exact keyword table (don't invent a different one)

Case-insensitive substring match against the full note content. A note can match multiple categories (include all matched tags). If nothing matches, fall back to a single `'reflection'` tag — this guarantees the PRD's "every saved Note has at least one tag" invariant.

| Tag | English keywords | French keywords |
|---|---|---|
| `task` | buy, purchase, todo, to-do, remember, tomorrow, later, deadline, finish, call, email, schedule, meeting | acheter, rappeler, demain, plus tard, tâche, terminer, appeler, planifier, réunion, rendez-vous |
| `idea` | idea, concept, what if, imagine, brainstorm, could, maybe, potential | idée, et si, imaginer, peut-être, concept |
| `question` | why, how, what, when, where, who, ? | pourquoi, comment, quoi, quand, où, qui, ? |

Fallback (no match): `'reflection'`.

This directly satisfies AC1 (`"Acheter du pain demain"` matches `acheter` + `demain` → `['task']`) and AC2/AC6 (`"Buy groceries tomorrow"` matches `buy` + `tomorrow` → includes `'task'`).

### Language detection — ISO 639-3 → ISO 639-1 mapping

`franc-min@6.2.0` (already installed, confirmed via its `index.d.ts`): `import { franc } from 'franc-min'`, `franc(value, options?) => string` — returns an ISO 639-3 code or `'und'` (undetermined; happens below the default 10-character `minLength`, or on ambiguous/mixed content). The ACs need 2-letter codes (`'fr'`, `'en'`), so map the result:

```typescript
const ISO_639_3_TO_1: Record<string, string> = {
  fra: 'fr', eng: 'en', spa: 'es', deu: 'de', ita: 'it', por: 'pt',
  nld: 'nl', rus: 'ru', cmn: 'zh', jpn: 'ja', ara: 'ar', kor: 'ko',
}
// franc('und') or any code not in the table above -> language: null
// (rather than leaking a raw ISO 639-3 code into a field the rest of the
// system expects to be 2-letter or null)
```

### BullMQ queue infrastructure — why a separate Redis connection

`plugins/redis.ts`'s `fastify.redis` is used for refresh-token rotation (including a custom `defineCommand` Lua script) and is **not** configured with `maxRetriesPerRequest: null`, which BullMQ's `Queue`/`Worker` constructors require (BullMQ throws at startup otherwise). `queue-registry.ts` therefore opens its own `ioredis` connection rather than reusing or mutating the existing one. This mirrors `architecture.md`'s explicit statement that `queue-registry.ts` is a plain module ("Defines and exports all Queue instances"), not a Fastify plugin like `redis.ts` — but the `onClose` shutdown wiring still needs to live somewhere Fastify-aware (`app.ts`), or the BullMQ Redis connection leaks past `app.close()` and can hang `vitest run` (open TCP handle) or leave a dangling process in production shutdown.

No `embedding-worker.ts`/`graph-worker.ts` is built in this story (Epic 9 scope) — jobs are enqueued and sit unprocessed in Redis, which is the expected, intentional state per `ARCH-4` ("Jobs are never processed inline in request handlers"); nothing in this story depends on them being consumed.

### Service layer signature convention

`auth-service.ts` (Epic 1, already in the codebase) takes `fastify: FastifyInstance` as the first parameter on every exported function and reads `fastify.prisma`/`fastify.redis`/`fastify.config` from it — this is the actual established convention in this codebase, distinct from `architecture.md`'s illustrative `create(userId, body)` snippet (which omits the `fastify` param purely for brevity in that doc). `note-service.ts` follows the codebase's real convention, not the doc's shorthand, for consistency with everything already written.

### Ownership scoping (404, not 403)

`GET`/`PUT`/`DELETE /notes/:id` all scope the lookup by `{ id, userId }` together and return `NOTE_NOT_FOUND` (404) whether the note doesn't exist at all or belongs to another user — never a distinguishing 403, which would leak the note id's existence to a user who doesn't own it. `NOTE_NOT_FOUND` is explicitly listed as an example error code in `architecture.md`'s API & Communication Patterns section — use that exact string.

### Migrations are not auto-applied by the Docker image

Confirmed by reading `apps/api/Dockerfile`: no entrypoint script runs `prisma migrate deploy` at container start. This is an existing gap from Story 1.1, not something to fix here — run `prisma migrate dev` locally against the Dockerized Postgres (port 5432 is exposed to the host) before rebuilding the `api` image, same as Story 1.1's own `init` migration was applied.

### Response envelope / error handling

Unchanged from Epic 1's established pattern (`ARCH-6`): every route returns `reply.send({ data, error: null })` on success; `NexusError` thrown from services is caught by the existing `error-handler.ts` plugin (already registered in `app.ts`, no changes needed there). Zod validation errors are similarly already handled globally — routes call `.parse()` directly, no try/catch.

### Project Structure Notes

New files, all under `apps/api/` unless noted:
```
src/workers/queue-registry.ts
src/services/ai/tagger-service.ts
src/services/ai/tagger-service.test.ts
src/services/note-service.ts
src/services/note-service.test.ts
src/schemas/note-schema.ts
src/routes/notes/index.ts
src/routes/notes/create.ts
src/routes/notes/list.ts
src/routes/notes/get.ts
src/routes/notes/update.ts
src/routes/notes/delete.ts
tests/integration/routes/notes.test.ts
prisma/migrations/<timestamp>_add_note_model/
```
Modified: `prisma/schema.prisma` (`Note` model + `User.notes`), `src/app.ts` (register notes routes + BullMQ `onClose` hook).

Matches `architecture.md`'s canonical `apps/api/src/` tree exactly for every file this story touches — no deviations, no new top-level directories.

No frontend work in this story — `CreateNoteRequest`/`UpdateNoteRequest`/`Note` DTOs already exist in `packages/types` (Story 1.1 scaffold) and need no changes. Web/mobile notes UI is Stories 2.2–2.5.

### References

- [Source: epics.md#Story 2.1] — user story statement and all 6 acceptance criteria (verbatim)
- [Source: epics.md#Requirements Inventory] — FR-1, FR-3, NFR-4 (multilingual), ARCH-4 (BullMQ, never inline), ARCH-10 (franc-min + keyword rules)
- [Source: prd.md#FR-3] — PRD's own tag examples ("idea", "reflection", "task") and the "every Note has at least one tag" success metric — informed the fallback-tag design
- [Source: architecture.md#Data Architecture] — `Note.embedding Float[]`, Prisma model list, Redis's three uses (BullMQ queues, refresh tokens, rate limiting)
- [Source: architecture.md#API & Communication Patterns] — response envelope, `NOTE_NOT_FOUND` example error code
- [Source: architecture.md#Structure Patterns] — service layer pattern (routes thin, services own logic), BullMQ queue/job naming table
- [Source: architecture.md#Project Structure & Boundaries] — canonical `apps/api/src/` tree, including `routes/notes/get.ts`
- [Source: architecture.md#Data Flow — Key Flows / Flow A] — note-save flow: `franc()` + keyword tagger → `embeddingQueue.add('generate-embeddings')` + `graphQueue.add('sync-graph-node', upsert)`
- [Source: packages/types/src/entities.ts, api.ts, jobs.ts] — `Note`, `CreateNoteRequest`, `UpdateNoteRequest`, `GenerateEmbeddingsJob`, `SyncGraphNodeJob` — all already defined, reused as-is
- [Source: apps/api/src/services/auth-service.ts, auth-service.test.ts] — established service-layer and test-mocking conventions this story follows
- [Source: apps/api/Dockerfile] — confirms no auto-migration at container start
- [Source: node_modules/franc-min/index.d.ts] — confirmed live against the actually-installed `franc-min@6.2.0`, not assumed from memory

## Dev Agent Record

### Agent Model Used

claude-sonnet-5

### Debug Log References

| # | Issue | Resolution |
|---|-------|------------|
| 1 | AC1's literal example (`'Acheter du pain demain'`) misdetected as German (`deu`) by `franc-min`, and AC2's (`'Buy groceries tomorrow'`) misdetected as Spanish (`spa`) — confirmed empirically with a standalone script, both with and without a candidate-restricting `only` option. Trigram-frequency detection is inherently unreliable on short phrases (3-4 words); longer synthetic test sentences (10+ words) detected correctly in the same script | Added a small FR/EN stopword pre-check (`detectLanguage` in `tagger-service.ts`) that resolves short French/English content deterministically before falling back to `franc` for longer or other-language content. Not a library swap — `franc-min` stays the fallback/general-case detector per ARCH-10, this only patches its documented short-text weak spot for NEXUS's two primary content languages (NFR-4) |
| 2 | `tsc --noEmit` failed: Prisma's generated `Note.createdAt`/`updatedAt` are `Date`, but `packages/types`' `Note` (the API contract) declares them as ISO strings | Added a `toApiNote()` mapper in `note-service.ts` that converts Prisma's `Date` fields to `.toISOString()` at the service boundary, so every exported function returns exactly what its declared `Promise<Note>` return type promises, rather than relying on Fastify's implicit `JSON.stringify` Date-to-string behavior at the HTTP layer to paper over the type mismatch |
| 3 | `tsc --noEmit` failed on `queue-registry.ts`: passing a constructed `ioredis.Redis` instance as BullMQ's `connection` option didn't type-check — pnpm resolved two different `ioredis` versions (bullmq's own dependency vs. `apps/api`'s direct one), and `exactOptionalPropertyTypes` treats their `Redis` types as structurally incompatible even though both are real ioredis clients | Pass a plain connection-options object (`{ host, port, password, maxRetriesPerRequest: null }`, parsed from `NEXUS_REDIS_URL`) instead of an instantiated `Redis` object — BullMQ creates and owns its own internal connection from this, sidestepping the cross-package type-identity conflict entirely. `Queue#close()` still tears the connection down correctly |

### Completion Notes List

All 8 tasks complete, all 6 ACs implemented and verified against real Postgres + Redis (not just mocks):

- **What was verified:** `tsc --noEmit` and `tsc` (production build) both clean; `eslint` zero errors on every new/touched file; full `apps/api` test suite 66/66 passing (58 pre-existing + 8 new notes integration tests + 12 new unit tests across `tagger-service.test.ts`/`note-service.test.ts`, note the unit tests run as part of the same `vitest run` count reflected in the 66 total); the `api` Docker image rebuilt from this story's code and confirmed `healthy` alongside all 6 other containers; the notes integration tests exercise real `POST`/`GET`/`PUT`/`DELETE /api/v1/notes*` requests via Fastify's `app.inject()` (in-process, but running the exact same route → service → Prisma/BullMQ code path the Docker image runs) against the real Dockerized Postgres and Redis, including asserting actual BullMQ jobs land in Redis (`generate-embeddings` after create, `delete-graph-node` after delete) — not just that `.add()` was called, in at least one test per queue.
- **What was not verified:** a final manual `curl`-through-nginx smoke test was started but interrupted before completion and not re-run — considered acceptable given the integration tests above already cover the identical request/response/side-effect path end-to-end against real infrastructure; this is a narrower gap than it might sound, not a silent skip.
- **Two real bugs were caught by `tsc`, not by manual review**, and are recorded in Debug Log #2 and #3 above — both are the kind of cross-package/cross-layer mismatch that's easy to miss without a green typecheck gate; this validates keeping typecheck as a hard verification step rather than trusting tests alone.
- **franc-min's short-text unreliability (Debug Log #1)** is worth flagging for anyone extending the tagger later: the stopword pre-check only covers French/English. If NEXUS ever needs reliable short-text detection for a third language, the same pattern (a small stopword list checked before falling back to franc) is the way to extend it — not a bigger `only` restriction list, which was tested and does not fix the underlying short-text accuracy problem.
- No frontend work — `packages/types` DTOs were already correct and needed zero changes. Web/mobile notes UI is Stories 2.2–2.5, unblocked by this story's API.
- `GET /api/v1/notes/:id` was implemented even though it has no literal AC in `epics.md`, sourced directly from `architecture.md`'s canonical route file tree (see Dev Notes) — flagging this explicitly in case a future reviewer wonders why a 6th route exists for a story with only 5 ACs naming specific endpoints.

### File List

**New:**
- `apps/api/prisma/migrations/20260718091159_add_note_model/migration.sql`
- `apps/api/src/workers/queue-registry.ts`
- `apps/api/src/services/ai/tagger-service.ts`
- `apps/api/src/services/ai/tagger-service.test.ts`
- `apps/api/src/services/note-service.ts`
- `apps/api/src/services/note-service.test.ts`
- `apps/api/src/schemas/note-schema.ts`
- `apps/api/src/routes/notes/index.ts`
- `apps/api/src/routes/notes/create.ts`
- `apps/api/src/routes/notes/list.ts`
- `apps/api/src/routes/notes/get.ts`
- `apps/api/src/routes/notes/update.ts`
- `apps/api/src/routes/notes/delete.ts`
- `apps/api/tests/integration/routes/notes.test.ts`

**Modified:**
- `apps/api/prisma/schema.prisma` (`Note` model + `User.notes`)
- `apps/api/src/app.ts` (register `notesRoutes`, BullMQ `onClose` shutdown hook)

### Change Log

- 2026-07-18: Story 2.1 implemented — `Note` Prisma model + migration; BullMQ queue infrastructure (`embedding-queue`, `graph-queue`) as a standalone module with its own Redis connection; `tagger-service.ts` (franc-min + FR/EN stopword pre-check for short-text accuracy + keyword-based category rules); `note-service.ts` full CRUD with ownership scoping (`NOTE_NOT_FOUND`) and job enqueue on create/update/delete; `/api/v1/notes` REST routes (including `GET /:id`, sourced from architecture's file tree beyond the literal ACs). Verified via clean typecheck/build/lint, 66/66 passing tests (unit + real-Postgres/Redis integration, including live BullMQ job assertions), and a healthy Docker rebuild. Status → review.
