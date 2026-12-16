# Story 30.4: My own photo on an exercise

Status: review

Requirements: `../planning-artifacts/epics/epic-30-session-screen-sections-objectives.md`, "Story 30.4" — all its
bullets are acceptance criteria. Independent of 30.1–30.3.

## Design decisions (do not reopen)

- **Mirror the weigh-in photos end to end**: `apps/mobile/src/offline/photo-repo.ts` and the `WeightPhoto` model with
  its API routes, upload storage, deletion, restore and export. Find every place `WeightPhoto` / `weight_photos`
  appears and decide for each whether exercise photos need the same.
- **Data**: `ExercisePhoto` (id generated on the phone, userId, exerciseId, file, timestamps), one per exercise —
  replacing deletes the old one (tombstone, so the PC removes its file).
- **UI**: on `app/exercises/[id].tsx`, beside `ExerciseDemo`: "Prendre une photo", "Choisir dans la galerie", then
  "Remplacer" / "Retirer". Offered when the catalogue has no match; a matched exercise keeps its demonstration
  photos (a photo already added stays visible and removable).
- No AI image generation, and the photo is never sent to an AI.
- The upload route validates type and size like the weigh-in one and checks the exercise belongs to the user.

## Constraints

Same as 30.2: no command against the real database (migration SQL written, not applied), no commit, UI through `L()`
in fr / en / es, offline schema version bumped with its migration, README updated, typecheck / lint / targeted tests.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`).

### Completion Notes

- Migration `20261208150000_exercise_photo` is written (generated offline with `prisma migrate diff`), not applied to
  the real database; the integration tests applied it to the `_test` one. Offline schema v34.
- The API must be updated (and migrated) before the app: until then an upload fails and is retried at a later sync.
- Offered when `muscles.catalogId` is empty: no match, or not searched yet.
- A matched exercise with an earlier photo shows it with "Retirer" only.
- Differences with the weigh-in photos: the phone keeps a tombstone even for a photo not marked as sent (an upload
  under way cannot bring it back); the API replaces the exercise's previous photo on upload (`exerciseId` unique);
  one failed upload does not stop the others; a photo replaced on the PC replaces the phone's sent copy.
- Same as the weigh-in photos: 25 MB multipart limit, not counted in the pending badge, not in the sync engine,
  covered by `backup.sh` through `uploads/`, removed with the account.
- `sync-guard` agent not spawned; its checklist was applied by hand.
- `pnpm lint` has one error that predates this story (`apps/api/src/services/energy-service.ts`, unused `DAY_MS`).
- The mobile part was not tried on a device.

### File List

- `packages/types/src/entities.ts`
- `apps/api/`: `prisma/schema.prisma`, `prisma/migrations/20261208150000_exercise_photo/` (new),
  `src/routes/exercises/photos.ts` (new), `src/routes/exercises/index.ts`, `src/services/account-service.ts`,
  `tests/integration/routes/exercise-photos.test.ts` (new), `tests/integration/routes/delete-account.test.ts`
- `apps/mobile/`: `app/exercises/[id].tsx`, `src/components/workouts/ExercisePhotoCard.tsx` (new),
  `src/offline/exercise-photo-repo.ts` (new), `src/offline/models/ExercisePhotoModel.ts` (new),
  `src/offline/{schema,migrations,local-tables,database,sync-executor}.ts`, `src/lib/pick-photo.ts`,
  `src/i18n/{fr,en,es}/sport.ts`
- `README.md`
