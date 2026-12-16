---
baseline_commit: 1fdaaa3
---

# Story 11.1: Person & Mention API, Prisma models

Status: done

## Story

As Mel,
I want full CRUD for Person profiles and the ability to link them to any Entry,
So that I can build a lightweight directory of people in my life without over-engineering it.

## Acceptance Criteria

1. **Given** `POST /api/v1/people` with `{ name, photoUrl, relationType, note, links }`, **when** created, **then** `{ data: Person, error: null }` is returned with `name` required and all other fields nullable.
2. **Given** `GET /api/v1/people`, **when** called, **then** all Persons for the authenticated user are returned, searchable by `name` via a `?q=` query param.
3. **Given** `PUT /api/v1/people/:id` and `DELETE /api/v1/people/:id`, **when** called, **then** the Person is updated or removed; deleting a Person removes their profile but leaves the Entries that mentioned them unaffected.
4. **Given** `POST /api/v1/mentions` with `{ personId, entryType, entryId }`, **when** created, **then** a `Mention` record links the Person to the Entry, and `GET /api/v1/people/:id/mentions` returns it (with a lightweight preview of the mentioned Entry).
5. **Given** `DELETE /api/v1/mentions/:id`, **when** called, **then** the Mention link is removed without affecting the underlying Entry or Person.

## Tasks / Subtasks

- [x] Task 1 — Prisma `Person`/`Mention` models (AC: 1-5)
  - [x] **UPDATE** `apps/api/prisma/schema.prisma` — add `model Person` (`name String`, `photoUrl String?`, `relationType String?`, `note String?`, `links Json?`, standard `userId`/`user`/timestamps/`@@index([userId])`) and `model Mention` (`personId`/`person` relation `onDelete: Cascade`, `userId`/`user` relation `onDelete: Cascade` for ownership checks mirroring `HabitLog`'s pattern, `entryType String`, `entryId String`, `createdAt`, `@@unique([personId, entryType, entryId])` to make re-mentioning the same person on the same entry a no-op, `@@index([personId])`). Add `people Person[]` and `mentions Mention[]` to `User`. No relation from `Mention` to `Note`/`Dream`/`Event` — `entryType`/`entryId` is a deliberate polymorphic soft reference, which is also *why* AC3's "deleting a Person leaves Entries unaffected" holds for free (nothing points from Entry → Person)
  - [x] Run `pnpm --filter @nexus/api exec prisma migrate dev --name add_person_mention_models`
- [x] Task 2 — Shared types (AC: 1-5)
  - [x] **UPDATE** `packages/types/src/entities.ts` — add `PersonLinkType` union (`'phone' | 'email' | 'github' | 'linkedin' | 'website'`), `PersonLink { type, value }`, `Person`, `MentionEntryType` (`'note' | 'dream' | 'event'`), `Mention`, `MentionWithEntry` (adds `entryPreview: string`, `entryDate: string | null`)
  - [x] **UPDATE** `packages/types/src/api.ts` — add `CreatePersonRequest`/`UpdatePersonRequest`/`CreateMentionRequest` DTOs
- [x] Task 3 — `person-schema.ts` / `mention-schema.ts` validation (AC: 1-5)
  - [x] Create `apps/api/src/schemas/person-schema.ts` — reuse `dream-schema.ts`'s NUL/surrogate guard for `note`. `name` required trimmed 1-200 chars. `photoUrl` optional URL string. `relationType` optional trimmed string. `links` optional array (max 10) of `{ type: enum, value: trimmed string }`. `createPersonSchema`, `updatePersonSchema` (identical shape), `listPeopleQuerySchema { q? }`
  - [x] Create `apps/api/src/schemas/mention-schema.ts` — `createMentionSchema { personId: uuid, entryType: enum('note','dream','event'), entryId: uuid }`
- [x] Task 4 — `person-service.ts` / `mention-service.ts` (AC: 1-5)
  - [x] Create `apps/api/src/services/person-service.ts` mirroring `dream-service.ts` structure (`toApiPerson`, `findOwnedOrThrow` → 404 `PERSON_NOT_FOUND`, `runMutationOrNotFound`) — no embedding/graph queue enqueueing (Persons are out of Idea Graph scope). `create`/`list` (search `name` insensitive `contains` via `q`)/`get`/`update`/`deletePerson`
  - [x] Create `apps/api/src/services/mention-service.ts` — `create(personId, entryType, entryId)`: verify the Person is owned by the user (`PERSON_NOT_FOUND` 404 otherwise), verify the referenced Entry exists and is owned by the user by querying the corresponding Prisma model for `entryType` (`note`/`dream`/`event` → `NexusError('ENTRY_NOT_FOUND', 404, ...)`), then `prisma.mention.create` (swallow `P2002` unique-constraint hits as a no-op success, returning the existing row, since AC4 doesn't require rejecting a duplicate mention). `listForPerson(personId)`: verify Person ownership, fetch all `Mention`s, then batch-fetch entry previews per `entryType` group (Note → truncated `content`, Dream → `title ?? narrative` truncated, Event → `title`) into `MentionWithEntry[]`. `deleteMention(userId, mentionId)`: ownership via `Mention.userId`, 404 `MENTION_NOT_FOUND`
- [x] Task 5 — Routes (AC: 1-5)
  - [x] Create `apps/api/src/routes/people/{create,list,get,update,delete,mentions,index}.ts` mirroring `routes/dreams/*.ts` structure
  - [x] Create `apps/api/src/routes/mentions/{create,delete,index}.ts`
  - [x] **UPDATE** `apps/api/src/app.ts` — register `peopleRoutes` at `/api/v1/people` and `mentionsRoutes` at `/api/v1/mentions`
- [x] Task 6 — Tests (AC: 1-5)
  - [x] Create `apps/api/src/services/person-service.test.ts` and `mention-service.test.ts` mirroring `dream-service.test.ts`'s fake-Prisma pattern: AC1/AC2 (create/search), AC3 (update/delete + cross-user 404), AC4 (mention create + entry preview), AC5 (mention delete), plus the duplicate-mention no-op and cross-type entry ownership checks
- [x] Task 7 — Verify (AC: 1-5)
  - [x] `pnpm --filter @nexus/api typecheck`, `pnpm --filter @nexus/api test`, `pnpm --filter @nexus/api build`

## Dev Notes

### Structural clone of Story 4.1 (Dream API), with the Mention side modeled on the ownership pattern in `HabitLog`

`Person` CRUD is a byte-for-byte pattern match to `dream-service.ts` minus the embedding/graph enqueueing (Persons are never embedded or graphed — out of scope per epics.md). `Mention` stores `userId` directly (like `HabitLog` stores both `habitId` and `userId`) purely so ownership checks and the `DELETE /mentions/:id` 404 don't require a join through `Person`.

### Polymorphic `entryType`/`entryId` — no FK, by design

`Mention.entryId` cannot be a real Prisma relation because it points at three different tables (`Note`/`Dream`/`Event`). This is why AC3 ("deleting a Person leaves Entries unaffected") is automatically satisfied: nothing references a `Person` from the Entry side. `mention-service.ts`'s `create` must manually verify the referenced entry exists and belongs to the calling user before inserting — do this with a small per-`entryType` switch against `prisma.note`/`prisma.dream`/`prisma.event`.

### Entry preview for `GET /people/:id/mentions`

Story 11.2's AC3 needs each mentioning Entry rendered with enough context to be useful (not just a raw id) — `listForPerson` returns `MentionWithEntry[]` with a short `entryPreview` string: Note → first ~80 chars of `content`, Dream → `title` if set else first ~80 chars of `narrative`, Event → `title`. Batch the lookups per `entryType` (one `findMany` per type, not N+1 per mention).

### Project Structure Notes

New: `apps/api/src/schemas/{person,mention}-schema.ts`, `apps/api/src/services/{person,mention}-service.ts` (+ `.test.ts`), `apps/api/src/routes/people/*.ts`, `apps/api/src/routes/mentions/*.ts`, migration.
Modified: `schema.prisma`, `app.ts`, `packages/types/src/{entities,api}.ts`.

### References

- [Source: epics.md#Story 11.1] — verbatim ACs
- [Source: apps/api/src/services/dream-service.ts] — CRUD pattern
- [Source: apps/api/src/prisma/schema.prisma#HabitLog] — dual `habitId`/`userId` ownership pattern reused for `Mention`
- [Source: architecture.md#Requirements to Structure Mapping] — `person-service`, `mention-service`, route file layout
