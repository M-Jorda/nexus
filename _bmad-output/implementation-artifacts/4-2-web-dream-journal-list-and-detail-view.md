---
baseline_commit: 8d59ad2d3379f10f57f10f75cceacfd4055242c1
---

# Story 4.2: Web — Dream journal list and detail view

Status: done

## Story

As Mel,
I want to browse my dream journal on the web and read full dream entries,
So that I can revisit past dreams and their emotional context.

## Acceptance Criteria

1. **Given** the Dreams sidebar link is clicked, **when** the Dreams view loads, **then** dreams are displayed as EntryRow components with the `cat-dreams` purple CategoryChip and the dream title (or first line of narrative if no title).
2. **Given** the Dreams view loads with no data, **when** SkeletonRow components are shown, **then** they match the height of real EntryRow components.
3. **Given** no dreams exist, **when** the Dreams view loads, **then** an empty state is shown: illustration + "No dreams yet. Tap + to record your first." + CTA.
4. **Given** a dream EntryRow is clicked, **when** the detail view opens, **then** title, narrative, emotions as CategoryChips, symbols as text tags, clarity rating (displayed as 1–5 filled dots), and creation date are all visible.
5. **Given** a search input is visible in the Dreams view, **when** a keyword is typed, **then** the list filters in real-time to matching dreams (title or narrative) within 1 second.

## Tasks / Subtasks

- [x] Task 1 — API client + composables (AC: 1, 4, 5)
  - [x] Create `apps/web/src/api/dreams.api.ts` — mirrors `notes.api.ts`'s `unwrap` pattern exactly: `list()`, `get(id)`, `create(...)`, `update(id, ...)`, `remove(id)` against `/dreams`
  - [x] Create `apps/web/src/composables/useDreams.ts` — mirrors `useNotes.ts`: `useDreamsList()`, `useDream(id)`, `useCreateDream()`, `useUpdateDream()`, `useDeleteDream()`, same `vue-query` cache-key/invalidation shape (`['dreams', 'list']`, `['dreams', 'detail', id]`)
- [x] Task 2 — `DreamRow.vue` (AC: 1)
  - [x] Create `apps/web/src/components/dreams/DreamRow.vue` mirroring `NoteRow.vue`, using `var(--color-cat-dreams)` (already defined in `style.css`) instead of `--color-cat-notes`. Row label: `dream.title ?? dream.narrative.split('\n')[0]` (first line fallback per AC1) — cap displayed length the same way `NoteRow`'s `line-clamp-1` already visually truncates, no separate substring logic needed
- [x] Task 3 — `DreamsView.vue` — replace the Story-1.1 stub (AC: 1, 2, 3, 5)
  - [x] **UPDATE** `apps/web/src/views/DreamsView.vue` (currently a one-line placeholder `<h1>Rêves</h1>`) — full list mirroring `NotesView.vue`'s loading/error/empty/populated states, plus a search `<input>` above the list (AC5) that filters the already-fetched `dreams` array client-side (`computed` over `title`/`narrative`, case-insensitive) — no network round-trip needed since the full list is already in memory and client-side filtering trivially satisfies the "within 1 second" bound
  - [x] Empty-state CTA opens `DreamForm` (Task 5, Story 4.3) in create mode — same wiring pattern as `NotesView.vue`'s `onQuickCapture`, except this one is **not** inert (Notes' was a forward-reference stub at the time it was written; Dreams' form exists by the time this task lands since 4.3 ships in the same epic pass)
- [x] Task 4 — `DreamDetailView.vue` (AC: 4)
  - [x] Create `apps/web/src/views/DreamDetailView.vue` mirroring `NoteDetailView.vue`'s structure (loading/error/loaded states, Modifier/Supprimer buttons, delete confirmation `Modal`). Renders: title (fallback to first narrative line if null — same rule as the row), narrative (`whitespace-pre-wrap`), emotions as `CategoryChip` (`--color-cat-dreams`), symbols as plain text tags (not CategoryChips — AC4 explicitly distinguishes "emotions as CategoryChips" from "symbols as text tags"), clarity rating as 1–5 filled/empty dots (●●●○○ style, not a numeric label), creation date via `formatEntryTimestamp`
- [x] Task 5 — Routing (AC: 1, 4)
  - [x] **UPDATE** `apps/web/src/router/index.ts` — add `{ path: '/dreams/:id', name: 'dream-detail', component: DreamDetailView }` (the `/dreams` route and its `DreamsView` import already exist from Story 1.1's scaffold; only the detail route and its import are new)
- [x] Task 6 — Verify (AC: 1–5)
  - [x] `pnpm --filter @nexus/web typecheck` (runs `vue-tsc`), `pnpm --filter @nexus/web run build` — no errors
  - [x] Manual verification via the running `web` dev container: navigate to `/dreams` with zero dreams (empty state), create dreams via the API directly (curl) or via Story 4.3's form once implemented, confirm list/detail/search all behave per AC

## Dev Notes

### `DreamsView.vue` and the `/dreams` route already exist — this is an UPDATE, not a CREATE

`apps/web/src/router/index.ts` already imports `DreamsView` and registers `/dreams` (Story 1.1 scaffold, ahead of any actual epic needing it). `AppSidebar.vue` already has a "Rêves" nav item pointing at `/dreams`. Do not re-add either — only replace `DreamsView.vue`'s body and add the missing `/dreams/:id` route + `DreamDetailView` import.

### Clarity rating rendering — AC4's "1–5 filled dots" is read-only display here

This story only *displays* `clarityRating` (an interactive 1–5 selector is Story 4.3's form concern, not this story's list/detail views). Render as five `●`/`○` characters (or five small `<span>` circles styled via the existing `--color-cat-dreams` token), filled up to `clarityRating`, all empty if `null`.

### Search is client-side, not the API's `?q=` param

The Dream API (Story 4.1) supports server-side `?q=`/`?emotion=` filtering, but `DreamsView.vue` already holds the full list in memory via `useDreamsList()` (same as `NotesView.vue`) — filtering that array locally on every keystroke is simpler, has zero network latency (trivially satisfies AC5's "within 1 second"), and avoids debounce/race-condition handling a server round-trip would need. The API's query params remain available for other future consumers (e.g., a dedicated search page at larger scale) but are not wired into this view.

### Project Structure Notes

New files:
```
apps/web/src/api/dreams.api.ts
apps/web/src/composables/useDreams.ts
apps/web/src/components/dreams/DreamRow.vue
apps/web/src/views/DreamDetailView.vue
```
Modified: `apps/web/src/views/DreamsView.vue` (stub → full view), `apps/web/src/router/index.ts` (new detail route).

### References

- [Source: epics.md#Story 4.2] — user story statement and all 5 acceptance criteria (verbatim)
- [Source: apps/web/src/views/NotesView.vue, NoteDetailView.vue, components/notes/NoteRow.vue] — exact structural patterns this story clones
- [Source: apps/web/src/composables/useNotes.ts, api/notes.api.ts] — data-layer pattern
- [Source: apps/web/src/style.css] — `--color-cat-dreams: #A855F7` already defined
- [Source: _bmad-output/implementation-artifacts/4-1-dream-api-and-prisma-dream-model.md] — the API contract this view consumes
