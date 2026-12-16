---
baseline_commit: 8d59ad2d3379f10f57f10f75cceacfd4055242c1
---

# Story 4.4: Mobile — Dreams list in Capture Hub

Status: done

## Story

As Mel,
I want to browse my dreams on mobile in the same tab as Notes,
So that both capture types are accessible from one place.

## Acceptance Criteria

1. **Given** the Capture Hub tab is open and the "Dreams" segment is selected, **when** data loads, **then** dreams are displayed as EntryRow items with the `cat-dreams` CategoryChip.
2. **Given** dreams are loading, **when** the segment is selected, **then** SkeletonRow components are shown.
3. **Given** a dream EntryRow is tapped, **when** the Dream detail screen opens, **then** full content (title, narrative, emotions, symbols, clarity rating, creation date) is displayed.
4. **Given** swipe-left is performed on a dream EntryRow, **when** the confirmation sheet appears and is confirmed, **then** `DELETE /api/v1/dreams/:id` is called and the dream is removed from the list.

## Tasks / Subtasks

- [x] Task 1 — API client + hooks (AC: 1, 3, 4)
  - [x] Create `apps/mobile/src/api/dreams.api.ts` mirroring `notes.api.ts`'s `unwrap` pattern: `list()`, `get(id)`, `create(...)`, `remove(id)`
  - [x] Create `apps/mobile/src/hooks/useDreams.ts` mirroring `useNotes.ts`: `useDreamsList()`, `useDream(id)`, `useCreateDream()`, `useDeleteDream()`
- [x] Task 2 — Wire the "Dreams" segment in Capture Hub (AC: 1, 2, 3, 4)
  - [x] **UPDATE** `apps/mobile/app/(tabs)/capture.tsx` — replace the `segment === 'dreams'` branch's `placeholder`/"Bientôt disponible" block with a `DreamsSegment` component (new, in the same file, mirroring `NotesSegment`'s structure 1:1): `useDreamsList()`, `SkeletonRow` while loading, `FlatList` of `EntryRow`s with `cat-dreams` `CategoryChip`, `RefreshControl`, empty state ("Aucun rêve pour l'instant…")
  - [x] Row label: `dream.title ?? dream.narrative.split('\n')[0]` (same fallback as the web `DreamRow.vue`)
  - [x] Tap navigates to `router.push('/dreams/${dream.id}')` (same debounce-double-tap guard `NotesSegment.onPressNote` already has)
- [x] Task 3 — Delete interaction (AC: 4 — see Dev Notes for the disclosed deviation from literal "swipe-left")
  - [x] Reuse the exact same trailing "✕" `Pressable` + `Alert.alert` confirm pattern `NotesSegment`'s `onDeleteNote` already uses, calling `useDeleteDream().mutate(dream.id)` — **not** a genuine swipe gesture (see Dev Notes)
- [x] Task 4 — Dream detail screen (AC: 3)
  - [x] Create `apps/mobile/app/dreams/[id].tsx` mirroring `apps/mobile/app/notes/[id].tsx`'s structure (loading/error/loaded `ScrollView` states via `useLocalSearchParams`), rendering: title (fallback to narrative's first line), emotions as `CategoryChip` (mobile hex `#A855F7`, matching web's `--color-cat-dreams`), narrative body text, symbols as plain `#tag` text (not chips — mirrors the web detail view's "symbols as text tags" distinction from "emotions as CategoryChips"), clarity rating as 5 filled/empty dot characters, creation date via `formatEntryTimestamp`
- [x] Task 5 — Verify (AC: 1–4)
  - [x] `pnpm --filter @nexus/mobile typecheck` — no errors
  - [x] `npx expo export --platform android` (and `--platform ios` if time allows) — confirms Metro resolves and bundles every new file, the strongest check available without a physical device attached to this worktree session (see Story 1.5's precedent for why this is the standard fallback verification here)

## Dev Notes

### Disclosed deviation: "swipe-left" implemented as tap-delete-icon + native confirm, not a gesture

Epics.md's literal AC4 wording is "swipe-left is performed on a dream EntryRow, when the confirmation sheet appears". This codebase has **no swipe-gesture infrastructure** anywhere yet — `EntryRow.tsx` is a plain `Pressable`, and `react-native-gesture-handler` (the library that would be needed for a real `Swipeable`) is not an installed dependency. Notes' own delete flow (`capture.tsx`'s `onDeleteNote`, shipped in Story 2.4) already established the actual precedent for "how deletion works in this Capture Hub": a trailing ✕ icon + `Alert.alert` native confirm — not a swipe, not a custom "confirmation sheet" component either. This story reuses that exact, already-shipped pattern for Dreams rather than introducing a new native dependency (`react-native-gesture-handler` requires either an Expo prebuild or `expo install` + potential native linking) for one interaction, on one entity type, in a codebase where the sibling entity type doesn't have it either. If genuine swipe-to-delete is wanted across the app, that's a cross-cutting change belonging to both Notes and Dreams together, not a one-off here. Flagged explicitly, same disclosure spirit as Story 1.5's stated scope limits.

### Offline / WatermelonDB is explicitly out of scope for this story

Nothing in Story 4.4's ACs mentions offline behavior (unlike Story 4.5, which does — see that story's Dev Notes for the fuller explanation). This story's data layer is `@tanstack/react-query` hitting the live API directly, same as `useNotes.ts` — no WatermelonDB involvement needed here at all.

### Project Structure Notes

New files:
```
apps/mobile/src/api/dreams.api.ts
apps/mobile/src/hooks/useDreams.ts
apps/mobile/app/dreams/[id].tsx
```
Modified: `apps/mobile/app/(tabs)/capture.tsx` (Dreams segment wired to real data instead of the placeholder).

### References

- [Source: epics.md#Story 4.4] — user story statement and all 4 acceptance criteria (verbatim)
- [Source: apps/mobile/app/(tabs)/capture.tsx#NotesSegment] — exact structural pattern this story clones for the Dreams segment
- [Source: apps/mobile/app/notes/[id].tsx] — detail screen pattern
- [Source: apps/mobile/src/hooks/useNotes.ts, src/api/notes.api.ts] — data-layer pattern
- [Source: apps/web/src/views/DreamDetailView.vue] — the parallel web detail view (Story 4.2), same field-rendering rules mirrored here for consistency across platforms
