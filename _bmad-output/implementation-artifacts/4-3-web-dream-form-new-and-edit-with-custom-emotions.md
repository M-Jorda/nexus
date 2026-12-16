---
baseline_commit: 8d59ad2d3379f10f57f10f75cceacfd4055242c1
---

# Story 4.3: Web — Dream form (new and edit) with custom emotions

Status: done

## Story

As Mel,
I want to create and edit dreams with all structured fields including custom emotions I add myself,
So that I can capture the full richness of my dream experience.

## Acceptance Criteria

1. **Given** the "New Dream" button is clicked, **when** the dream form opens, **then** fields for title (optional text), narrative (textarea, optional), emotions (multi-select), symbols (free tag input), and clarity rating (1–5 star/dot selector) are shown.
2. **Given** the emotions multi-select, **when** opened, **then** a preset list of emotions is shown (e.g., Fear, Joy, Sadness, Curiosity, Calm) plus an "Add custom…" input.
3. **Given** Mel types "Melancholy" in the custom emotion input and saves it, **when** the dream form is reopened later, **then** "Melancholy" appears in the emotions preset list.
4. **Given** a dream is saved with only a narrative (all other fields left empty), **when** submitted, **then** `POST /api/v1/dreams` succeeds and the dream appears in the list.
5. **Given** an existing dream is opened for editing, **when** the form opens, **then** all fields are pre-filled with existing values; saving calls `PUT /api/v1/dreams/:id` and the detail view reflects the updates.

## Tasks / Subtasks

- [x] Task 1 — `DreamForm.vue` (AC: 1, 4, 5)
  - [x] Create `apps/web/src/components/dreams/DreamForm.vue` mirroring `NoteForm.vue`'s `Modal`-wrapped, `open`/`note` prop, `saved`/`close` emit shape, adapted to `open`/`dream?: Dream` props. Uses `useCreateDream`/`useUpdateDream` from Story 4.2's composable. Re-syncs all fields on `[open, dream?.id]` change (same stale-content guard `NoteForm.vue` has for A→B navigation while open)
  - [x] Fields: `title` (`<input type="text">`, optional), `narrative` (`<textarea>`, same `maxlength="10000"` as Notes — required per Story 4.1's schema, so submit is disabled while empty, mirroring `NoteForm`'s `content.trim().length === 0` disable rule), symbols (free tag input — `<input>` that appends to a `symbols: string[]` ref on Enter/comma, each rendered as a removable chip), clarity rating (5 tappable dot/star buttons setting `clarityRating: number | null`, click-again-to-clear same value = unset)
- [x] Task 2 — Emotions multi-select with custom additions (AC: 2, 3)
  - [x] `DEFAULT_EMOTIONS = ['Fear', 'Joy', 'Sadness', 'Curiosity', 'Calm']` constant in `DreamForm.vue` (epics.md's literal example set — no config surface for this list exists elsewhere, so it lives as a local constant, same footing as `note-service.ts`'s hard-coded tag vocabulary)
  - [x] Full preset list shown to the user = `DEFAULT_EMOTIONS ∪ (distinct emotions across dreams.value from useDreamsList(), already loaded by the parent view)` — **no new API endpoint**, per Story 4.1 Dev Notes' explicit "custom emotions need no new table" decision. `DreamForm` receives the already-fetched `dreams` list as a prop (or calls `useDreamsList()` itself — a `vue-query` call already cached from `DreamsView`'s own call, so this doesn't trigger a duplicate network request) to compute this union
  - [x] Each preset renders as a toggleable chip (selected/unselected state); an "Add custom…" text input appends a new string directly into the dream's own `emotions` array on Enter — it does not need separate persistence since AC3's "reopened later" requirement is satisfied by the union-with-existing-dreams derivation above (the moment this dream saves with "Melancholy" in its `emotions`, the next form-open sees it in the union)
- [x] Task 3 — Wire "New Dream" entry points (AC: 1)
  - [x] **UPDATE** `apps/web/src/views/DreamsView.vue` — add a page-level "Nouveau rêve" button (Dreams has no equivalent of Notes' sidebar-level `QuickCaptureButton`; scope this button to the Dreams view itself, opening `DreamForm` in create mode — same as this story's Task 3 wiring for the empty-state CTA already stubbed in Story 4.2)
  - [x] **UPDATE** `apps/web/src/views/DreamDetailView.vue` — "Modifier" button opens `DreamForm` pre-filled with the current dream (mirrors `NoteDetailView.vue`'s edit wiring exactly)
- [x] Task 4 — Verify (AC: 1–5)
  - [x] `pnpm --filter @nexus/web typecheck`, `pnpm --filter @nexus/web run build` — no errors
  - [x] Manual verification: create a dream with only narrative (AC4), create one with a custom emotion "Melancholy", reopen the form and confirm it's offered as a preset (AC3), edit an existing dream and confirm all fields pre-fill (AC5)

## Dev Notes

### Why no `CustomEmotion` table (cross-reference to Story 4.1)

This is the single most important design decision spanning 4.1–4.3: emotions are **not** a separate persisted vocabulary. The "preset list" the user sees is computed, not stored — `DEFAULT_EMOTIONS` (a hardcoded constant) unioned with whatever emotion strings already exist across the user's own dreams (available for free from the same `useDreamsList()` query the list view already runs). This avoids a migration, an endpoint, and a sync concern, at the cost of: a custom emotion only becomes "known" after being saved on at least one dream (acceptable — matches AC3's literal wording, which tests exactly this "type it, save it, reopen, see it" flow, not "see it before ever saving").

### Symbols vs. emotions — different input paradigms, do not conflate

Emotions are multi-select from a bounded (if extensible) preset list — chips you toggle. Symbols are unbounded free-text tags — chips you type-and-add, no preset, no dedup-across-dreams concept (AC1 calls this out explicitly as "free tag input", separate from the emotions multi-select). Do not reuse one input component for both; their interaction models differ.

### Modal width

`Modal.vue` (shared, from Story 2.3) is `max-w-md` — already used successfully for `NoteForm.vue`'s single-textarea form. `DreamForm` has five fields instead of one; if `max-w-md` reads as cramped once built, widen via a prop or a `DreamForm`-local override rather than changing `Modal.vue`'s default (which `NoteForm` and future non-Dream consumers still rely on at the current width).

### Project Structure Notes

New files:
```
apps/web/src/components/dreams/DreamForm.vue
```
Modified: `apps/web/src/views/DreamsView.vue` (New Dream button), `apps/web/src/views/DreamDetailView.vue` (Modifier wiring).

### References

- [Source: epics.md#Story 4.3] — user story statement and all 5 acceptance criteria (verbatim)
- [Source: apps/web/src/components/notes/NoteForm.vue] — Modal-wrapped form pattern, stale-content guard, submit-disable rule
- [Source: _bmad-output/implementation-artifacts/4-1-dream-api-and-prisma-dream-model.md#Dev Notes] — "custom emotions need no new table" decision, restated and implemented here
- [Source: _bmad-output/implementation-artifacts/4-2-web-dream-journal-list-and-detail-view.md] — `useDreamsList`/`useCreateDream`/`useUpdateDream` composables this form consumes
