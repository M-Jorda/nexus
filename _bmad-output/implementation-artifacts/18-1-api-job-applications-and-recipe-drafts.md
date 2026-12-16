# Story 18.1: API — job applications and recipe drafts from dictation

Status: done

## Acceptance Criteria
1. Models JobApplication (status applied | interview | offer | rejected), JobInterview, RecipeDraft (ingredients JSON with a CIQUAL match or null), Card.applicationId; one additive migration for all of Epic 18 (with 18.2's Card.reviewedAt and EventMeta), applied to the live DB after a verified backup.
2. The AI sort also returns `applications` (company, role, status, interviewDate copied from the calendar, notes, stumbledNotions) and `recipes` (name, portions, ingredients with grams — the model converts "1 œuf" etc.). Validated item by item, capped.
3. A later dictation about the same company (accents/case ignored, like persons) updates the existing application: status change logged as `update_application` with the previous status as snapshot (undo restores it); a dated interview is added once; stumbled notions become notion cards linked to the application (context work).
4. A dictated recipe becomes a draft: each ingredient matched on CIQUAL (raw generic food first); unmatched → `match: null`. Never logged to a meal.
5. REST, user-scoped: `/applications` (list/get/create/update/delete, POST/DELETE interviews — adding one moves "applied" to "interview"), `/recipe-drafts` (list/get/delete, POST /:id/save → a regular recipe through the recipe service, then the draft is deleted).
6. Undo of created application / interview / recipe draft.

## Dev Agent Record
### File List
- apps/api/prisma/schema.prisma, prisma/migrations/20260925140000_epic18/
- apps/api/src/services/sort-service.ts (+ test), ai-action-service.ts, nutrition-service.ts (`searchCiqualFoods`), application-service.ts, recipe-draft-service.ts
- apps/api/src/routes/applications/, recipe-drafts/, src/schemas/memoire-schema.ts, src/app.ts
- apps/api/tests/integration/routes/applications.test.ts; packages/types (JobApplication, JobInterview, RecipeDraft)
### Completion Notes
- 3 integration tests (ACMÉ ↔ Acme update, undo, CIQUAL pricing with reserved test codes, save-as-recipe). Full suite 448/448, live counts unchanged. Backup backups/manual/nexus-pre-epic18-20260925-1117.dump (27 tables verified) → migrate deploy → api rebuilt; read-only smoke test of the new routes on the live API: 200.
