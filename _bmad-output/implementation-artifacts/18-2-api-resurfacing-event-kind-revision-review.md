# Story 18.2: API — resurfacing: event kind, revision, à revoir

Status: done

## Acceptance Criteria
1. Event kind (interview | correction) inferred **by rules** at read time from title + description, accents/case ignored: entretien / interview / entrevue / recrutement (not "entretien voiture/chaudière/vélo…"), correction / soutenance / évaluation / peer / examen / partiel. Only Mel's corrections are stored (EventMeta, server-side; the phone's offline Event table is untouched): `PUT /revision/:eventId/kind` { kind | null }.
2. `GET /revision/upcoming`: interviews and corrections from today to +14 days (Paris), with their item count.
3. `GET /revision/:eventId` (8 max, newest first): interview → notions of the application whose company the event names, then other interview notions; correction → school stumbles, then school notions. 404 for an event of neither kind.
4. `GET /review`: ≤ 2 open tasks due today or late + the card reviewed longest ago (never reviewed first); `POST /cards/:id/reviewed`.
5. User-scoped everywhere; tests.

## Dev Agent Record
### File List
- apps/api/src/services/revision-service.ts (+ unit test), src/routes/revision/, src/routes/review/, src/routes/cards/index.ts, src/app.ts
- apps/api/tests/integration/routes/revision.test.ts; packages/types (EventKind, RevisionEvent, Revision, Review)
- PRD A-10 amended (rules, not AI); architecture note
### Completion Notes
- 9 rule cases + 2 integration scenarios green; deployed with 18.1.
