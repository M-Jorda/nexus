---
baseline_commit: 1fdaaa3
---

# Story 11.5: Mobile — Person form + MentionPicker integrated into mobile capture forms

Status: done

## Story

As Mel,
I want to create Person profiles and tag `@mention`s from my phone,
So that capture stays fast even for relationship context.

## Acceptance Criteria

1. **Given** "New Person" is tapped on mobile, **when** the form opens, **then** the same fields as the web Person form are available, optimised for a full-screen mobile layout.
2. **Given** the CaptureSheet (Note or Dream mode) or the Event form, **when** `@` is typed, **then** the MentionPicker opens as a bottom sheet filtered by Person name.
3. **Given** the phone is offline, **when** a Person is created or a Mention is added, **then** it is stored in WatermelonDB (`PersonModel`/`MentionModel`) with `pending_sync: true` and synced automatically on reconnect.

## Tasks / Subtasks

- [x] Task 1 — Offline-first `useCreatePerson`/`useCreateMention` (AC: 3)
  - [x] **UPDATE** `apps/mobile/src/hooks/usePeople.ts` (Story 11.4) — `useCreatePerson`/`useCreateMention` follow `useCreateDream`'s online-first-with-offline-fallback shape exactly: generate the id client-side, attempt the network call when reachable, fall back to a WatermelonDB row (`pendingSync: true`) on failure or when offline
  - [x] **UPDATE** `apps/mobile/src/offline/sync-executor.ts` — add `people: 'person'` / `mentions: 'mention'` to `ENTITY_TYPE_BY_TABLE`, add `toPayload` cases for both tables (mirrors `dreams`' case; `mentions`' payload is `{ personId, entryType, entryId }`)
- [x] Task 2 — `people/new.tsx` mobile Person form (AC: 1)
  - [x] Create `apps/mobile/app/people/new.tsx` mirroring `dreams/new.tsx`'s full-screen form shell: name (required), photo URL + `<Image>` preview, relation type, free note, repeatable links editor (type picker + value input, matches web `PersonForm.vue`'s field set)
- [x] Task 3 — `MentionPicker` bottom sheet (AC: 2)
  - [x] Create `apps/mobile/src/components/people/MentionPicker.tsx` — a `TextInput` wrapper using the same caret-scan trigger-detection algorithm as the web `MentionPicker.vue` (`TextInput`'s `onSelectionChange`/`selection` prop gives the caret position RN-side), rendering matches in a `Modal` bottom sheet (same `transparent + slide` pattern as `dreams/new.tsx`'s emotions sheet) instead of a positioned absolute dropdown (no CSS-position equivalent in RN)
- [x] Task 4 — Integrate into `CaptureSheet` (Note/Dream modes) and the mobile Event form (AC: 2, 3)
  - [x] **UPDATE** `apps/mobile/src/components/capture/CaptureSheet.tsx`, `apps/mobile/src/components/capture/NoteEditModal.tsx`, `apps/mobile/src/components/capture/DreamEditModal.tsx`, `apps/mobile/app/dreams/new.tsx`, and the mobile Event form — swap the free-text field for `MentionPicker`, accumulate mentioned `Person`s, fire `useCreateMention` once per person after the entry save resolves (mirrors web Story 11.3's `createMentionsFor`)
- [x] Task 5 — Verify (AC: 1-3)
  - [x] `pnpm --filter @nexus/mobile typecheck`

## Dev Notes

### Table order in `OFFLINE_TABLES` decides same-batch mention correctness

Story 11.4 appended `'people'` then `'mentions'` (in that order) to `database.ts`'s `OFFLINE_TABLES`, itself already ordered notes/dreams/habit_logs/meal_entries/exercise_sets/events before that. `sync-executor.ts::runSync` builds its `operations` array by iterating that same array in order, so a Note and a Mention created together in one offline session always apply in the right order server-side (the entry the Mention references already exists in Postgres by the time `sync-service.ts::applyMention`, added in this story's API-side counterpart, runs its `assertEntryOwned`-equivalent check) — this is *why* the ordering in Story 11.4's Task 2 matters and must not be changed casually.

### `MentionPicker.tsx` cannot reuse the web component

React Native has no CSS `position: absolute` dropdown-below-caret equivalent, and `<textarea>` doesn't exist — this is a from-scratch RN component sharing only the caret-scan *algorithm* (not the code) with `apps/web/src/components/people/MentionPicker.vue`. A `Modal` bottom sheet (`transparent`, `animationType="slide"`) matching `dreams/new.tsx`'s existing emotions-sheet pattern is the natural RN equivalent of a dropdown here.

### Where each mobile capture surface actually lives

The pre-existing (uncommitted, Story 10.7-adjacent) session already refactored `capture.tsx`'s inline note/dream editing into `NoteEditModal.tsx`/`DreamEditModal.tsx` plus a `CaptureSheet.tsx` for new-entry creation — this story's mention integration touches whichever of those actually owns the free-text field at implementation time (verified by reading each file fresh, not assumed from this doc, since that refactor was still in flight when this story was written).

### Project Structure Notes

New: `apps/mobile/app/people/new.tsx`, `apps/mobile/src/components/people/MentionPicker.tsx`.
Modified: `apps/mobile/src/hooks/usePeople.ts`, `apps/mobile/src/offline/sync-executor.ts`, `apps/mobile/src/components/capture/{CaptureSheet,NoteEditModal,DreamEditModal}.tsx`, `apps/mobile/app/dreams/new.tsx`, mobile Event form.
Modified (API, closing the offline sync loop Story 11.1 didn't need yet): `apps/api/src/services/sync-service.ts`, `apps/api/src/schemas/sync-schema.ts`, `packages/types/src/sync.ts`.

### References

- [Source: epics.md#Story 11.5] — verbatim ACs
- [Source: apps/mobile/src/hooks/useDreams.ts::useCreateDream] — online-first/offline-fallback pattern this story clones
- [Source: apps/mobile/src/offline/sync-executor.ts] (Story 10.3) — payload-building/entityType dispatch this story extends
- [Source: apps/web/src/components/people/MentionPicker.vue] (Story 11.3) — the trigger-detection algorithm this story ports to RN
