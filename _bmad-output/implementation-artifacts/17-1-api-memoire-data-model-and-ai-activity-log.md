# Story 17.1: API — Mémoire data model and AI activity log

Status: done

## Story

As Mel, I want tasks, places, facts and knowledge cards stored with where they came from, and every AI action logged with an undo, so that the AI can file what I dictate and I stay in control of it.

## Acceptance Criteria

1. Prisma models Task, Place, Fact (exactly one of person/place — DB check constraint), Card (notion | stumble, school | work), AiAction (applied | undone | pending_confirmation | refused, snapshot for undo); Person.birthday ("MM-DD"); Note.sortedAt. Every Item carries `origin` (ai | user) and `sourceNoteId`.
2. Migration generated from a schema-to-schema diff (no shadow DB), purely additive; applied to the live DB after a verified pg_dump backup.
3. REST, all user-scoped with clean 404s: `/tasks` (GET ?status=open|done — open by due date, undated last; done newest first, 100 max; POST; PUT full with optional `done`; DELETE), `/places` (+ fact count, GET /:id), `/facts` (?personId= or ?placeId=, exactly one; subject must be Mel's), `/cards` (?kind, ?context), `/ai-actions` (GET newest first with the source note's first words; POST /:id/undo).
4. Undo: atomic conditional flip (a double tap → 409), deletes what a "create" produced (already gone = fine), restores the snapshot for "set_birthday"; undoing a created person/place also marks its cascade-deleted facts' log rows undone.
5. Person `birthday`: absent on update = unchanged (older app versions never wipe it), null = clear, validated MM-DD.
6. Integration tests on nexus_test.

## Dev Agent Record

### File List
- apps/api/prisma/schema.prisma, prisma/migrations/20260925100000_memoire/migration.sql
- apps/api/src/schemas/memoire-schema.ts, person-schema.ts
- apps/api/src/services/{task,place,fact,card,ai-action}-service.ts (new), person-service.ts
- apps/api/src/routes/{tasks,places,facts,cards,ai-actions}/index.ts (new), src/app.ts
- apps/api/tests/integration/routes/memoire.test.ts (new)
- packages/types/src/entities.ts, api.ts

### Completion Notes
- 9 integration tests green. Typecheck caught an unsafe `{ id: undefined }` Prisma filter (Prisma drops undefined keys → would match every row): facts now use a strict person-or-place union built once.
- Live DB: backup backups/manual/nexus-pre-memoire-20260925-0829.dump (22 tables, verified with pg_restore --list), then `prisma migrate deploy`. API deploy batched with 17.2.
- No confirmation endpoints yet: the 17.2 sorting only makes additive changes, so nothing is ever pending_confirmation in this epic.
