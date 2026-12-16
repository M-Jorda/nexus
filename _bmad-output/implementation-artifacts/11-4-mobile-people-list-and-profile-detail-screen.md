---
baseline_commit: 1fdaaa3
---

# Story 11.4: Mobile — People list and profile detail screen

Status: done

## Story

As Mel,
I want the same People directory on mobile,
So that I can look someone up before or during a conversation, on the go.

## Acceptance Criteria

1. **Given** the People tab/screen is open, **when** data loads, **then** Persons are displayed as PersonRow items with photo, name, and relation type.
2. **Given** a PersonRow is tapped, **when** the Person Detail screen opens, **then** the same fields and mentioning Entries as the web detail view are shown.
3. **Given** the phone is offline, **when** the People screen is opened, **then** Persons and their Mentions are read from the local WatermelonDB store.

## Tasks / Subtasks

- [x] Task 1 — API client + offline-first hooks (AC: 1-3)
  - [x] Create `apps/mobile/src/api/people.api.ts` mirroring `dreams.api.ts` (`list`, `get`, `create`, `update`, `remove`, `getMentions`, `createMention`, `deleteMention`)
  - [x] Create `apps/mobile/src/hooks/usePeople.ts` mirroring `useDreams.ts`'s offline-first shape exactly: `usePeopleList` (merges WatermelonDB `pending_sync` rows with the remote list when reachable, same as `useDreamsList`), `usePerson(id)` (remote-first, falls back to the local `PersonModel` row when offline or not-yet-synced), `usePersonMentions(id)` — mentions have no offline equivalent view beyond the locally-queued `MentionModel` rows for this person (server-side previews aren't computable offline; see Dev Notes), `useCreatePerson`/`useUpdatePerson`/`useDeletePerson`
- [x] Task 2 — WatermelonDB `PersonModel`/`MentionModel` (AC: 3)
  - [x] **UPDATE** `apps/mobile/src/offline/schema.ts` — bump to `version: 3`, add `people` (`name`, `photo_url?`, `relation_type?`, `note?`, `links_json`, `pending_sync`, `created_at`, `updated_at`) and `mentions` (`person_id` indexed, `entry_type`, `entry_id`, `pending_sync`, `created_at`) tables
  - [x] **UPDATE** `apps/mobile/src/offline/migrations.ts` — add a `toVersion: 3` step using `createTable` (not `addColumns` — these are brand-new tables) for both, so an already-installed app doesn't lose its existing unsynced rows (same rationale as the existing v2 migration's comment)
  - [x] Create `apps/mobile/src/offline/models/{PersonModel,MentionModel}.ts` mirroring `DreamModel.ts`
  - [x] **UPDATE** `apps/mobile/src/offline/database.ts` — register both models, extend `OfflineTableName`/`OFFLINE_TABLES` (append `'people'`, `'mentions'` — order matters for Story 11.5's offline mention-creation; see that story's sync-executor.ts Dev Notes)
- [x] Task 3 — `PersonRow.tsx` + `PeopleScreen` (AC: 1)
  - [x] Create `apps/mobile/src/components/people/PersonRow.tsx` mirroring the web `PersonRow.vue` (photo/initials circle, name, relation-type `CategoryChip`)
  - [x] Create `apps/mobile/app/people/index.tsx` mirroring `dreams/new.tsx`'s screen shell conventions (loading/error/empty states use the same `SkeletonRow`/`EntryRow` primitives as `(tabs)/index.tsx`)
- [x] Task 4 — Person Detail screen (AC: 2)
  - [x] Create `apps/mobile/app/people/[id].tsx` mirroring `dreams/[id].tsx`: name, photo, relation type, links (`Linking.openURL`), free note, mentioning Entries list (tap navigates to `/notes/:id`, `/dreams/:id`, or `/calendar`, same fallback as the web detail view)
- [x] Task 5 — Navigation entry point + registration (AC: 1)
  - [x] **UPDATE** `apps/mobile/app/_layout.tsx` — register `Stack.Screen` for `people/index` (title "Personnes") and `people/[id]` (title "Personne") inside the authenticated `Stack.Protected` block
  - [x] **UPDATE** `apps/mobile/app/(tabs)/index.tsx` — add a "Personnes" card (same visual pattern as the existing Notes/Calendar cards) navigating to `/people`, since `people/index` is a stack screen (architecture.md), not a 5th bottom tab
- [x] Task 6 — Verify (AC: 1-3)
  - [x] `pnpm --filter @nexus/mobile typecheck`

## Dev Notes

### Mentions have no server-computed "entryPreview" when read from WatermelonDB offline

`GET /people/:id/mentions`'s `entryPreview`/`entryDate` (Story 11.1) are computed server-side by joining against Note/Dream/Event tables — there is no offline equivalent of that join (the mentioned Entry might itself only exist locally, unsynced). AC3 only requires "Persons and their Mentions are read from the local WatermelonDB store" while offline, not a full preview — the offline fallback path in `usePersonMentions` renders local `MentionModel` rows with just `entryType` + a generic label (no preview text) when there's no network. This is the honest floor, not a silent gap — documented here since it's a real capability difference from the online path, consistent with how `useDream`'s offline fallback in Story 10.6 already accepts a reduced-fidelity local view.

### Read this codebase's mobile CLAUDE.md/AGENTS.md before any new Expo API

`apps/mobile/AGENTS.md` requires reading the versioned Expo docs before writing new code that touches Expo APIs. This story introduces no new Expo API surface (WatermelonDB, expo-router Stack.Screen, and React Native core components are all already used identically elsewhere in this app) — noted here so a reviewer can confirm nothing was missed, not skipped as an oversight.

### Project Structure Notes

New: `apps/mobile/src/api/people.api.ts`, `apps/mobile/src/hooks/usePeople.ts`, `apps/mobile/src/offline/models/{PersonModel,MentionModel}.ts`, `apps/mobile/src/components/people/PersonRow.tsx`, `apps/mobile/app/people/{index,[id]}.tsx`.
Modified: `apps/mobile/src/offline/{schema,migrations,database}.ts`, `apps/mobile/app/_layout.tsx`, `apps/mobile/app/(tabs)/index.tsx`.

### References

- [Source: epics.md#Story 11.4] — verbatim ACs
- [Source: apps/mobile/src/hooks/useDreams.ts, apps/mobile/app/dreams/[id].tsx] — offline-first pattern this story clones
- [Source: apps/mobile/src/offline/schema.ts, migrations.ts] — existing WatermelonDB versioning pattern
- [Source: apps/api/src/routes/people/*] (Story 11.1) — the online API surface this story's hooks consume
