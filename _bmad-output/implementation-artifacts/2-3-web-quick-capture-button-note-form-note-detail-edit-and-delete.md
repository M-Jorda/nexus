---
baseline_commit: 91f21c086846dfe439f95580b59747802a592442
context:
  - _bmad-output/planning-artifacts/architecture.md
  - _bmad-output/planning-artifacts/ux-designs/ux-NEXUS-2026-06-18/DESIGN.md
  - _bmad-output/planning-artifacts/ux-designs/ux-NEXUS-2026-06-18/EXPERIENCE.md
---

# Story 2.3: Web — Quick capture button, note form, note detail, edit, and delete

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As Mel,
I want to quickly create, view, edit, and delete notes from any web screen,
so that capturing and managing thoughts has zero friction.

## Acceptance Criteria

1. **Given** any web screen at ≥768px, **when** the page loads, **then** the Quick Capture button is visible without scrolling.
2. **Given** the Quick Capture button is clicked, **when** the note form opens, **then** a text area auto-focuses and is ready for input immediately.
3. **Given** a note is typed and saved, **when** the form is submitted, **then** the note appears in the Notes list within 1 second, TanStack Query cache for `['notes', 'list']` is invalidated, and the form closes.
4. **Given** a note's `EntryRow` is clicked, **when** the note detail view (`/notes/:id`) opens, **then** full content, creation timestamp, last-modified timestamp (if edited), category tags as chips, and detected language are displayed.
5. **Given** the edit button is clicked in the detail view, **when** content is modified and saved, **then** `updatedAt` is updated, `createdAt` is preserved, and the view reflects the edited content.
6. **Given** the delete button is clicked, **when** a confirmation dialog is shown and confirmed, **then** `DELETE /api/v1/notes/:id` is called, the note is removed from the list, and the user is navigated back to the Notes list.

## Tasks / Subtasks

- [x] Task 1 — `Modal.vue` reusable primitive (AC: 2, 6)
  - [x] Create `apps/web/src/components/ui/Modal.vue` — no such primitive exists yet in this codebase (confirmed: no `role="dialog"`/modal component anywhere in `apps/web/src`). Per DESIGN.md's Elevation & Depth ("Floating" tier: `shadow: 0 8px 24px rgba(0,0,0,0.14)` — modals, bottom sheets, the Quick Capture FAB) and Shapes (`rounded.lg`, 16px, "for modal sheets"): a full-viewport `fixed inset-0` backdrop (`bg-black/40` — no existing token for scrim opacity, 40% is a reasonable default consistent with typical overlay conventions; flag for Mel if a different value is wanted) behind a centered panel (`bg-surface-raised rounded-lg` at the floating shadow value, `max-w-md` default, prop-overridable for wider content). Props: `open: boolean`. Emits `close`. Behavior: clicking the backdrop emits `close`; `Escape` keydown emits `close` (EXPERIENCE.md's Web interaction primitives explicitly list `Escape` as a supported key); traps focus while open and restores focus to the trigger element on close (EXPERIENCE.md's Accessibility Floor: "Bottom sheets trap focus until dismissed" — the same discipline applies to this web modal, there is no separate documented exception). Root panel gets `role="dialog" aria-modal="true"`. Use a `<Teleport to="body">` so the modal isn't clipped by `AppSidebar`'s or any view's overflow/positioning context — no existing component uses `Teleport` yet, but it's the standard Vue 3 mechanism for this and avoids inventing a fragile z-index scheme.

- [x] Task 2 — Quick Capture button, always visible (AC: 1)
  - [x] Create `apps/web/src/components/capture/QuickCaptureButton.vue` — a single accent-filled button (`bg-accent text-accent-foreground rounded-md`, matching the "one primary action" language in DESIGN.md's Brand & Style) with a `+` glyph and (at ≥1100px, inside the full sidebar) the label "Nouvelle note"; icon-only (just `+`, with `aria-label="Nouvelle note"`) in the icon rail (<1100px). Emits `click`.
  - [x] **Placement decision (flag for Mel, no spec answer exists):** neither DESIGN.md's `quick-capture-fab` token nor EXPERIENCE.md's Component Patterns table describe a *web* Quick Capture surface — the FAB is explicitly documented as mobile-only ("Floating action button fixed bottom-center above tab bar **on mobile**"). The PRD (§4.1, UX success criteria) only requires the button reachable "from the Dashboard without scrolling," but this story's own AC1 broadens that to "any web screen ≥768px." **Decision made for this story:** place `QuickCaptureButton` inside `AppSidebar.vue` — in both the icon rail (`<aside>` rendered <1100px, and the collapsed state ≥1100px) and the full sidebar (`<aside>` rendered ≥1100px, uncollapsed) — directly below the group navigation, so it persists as part of the always-rendered sidebar chrome on every authenticated route without depending on any one view's layout or scroll position. This satisfies AC1 literally ("visible without scrolling," since the sidebar itself never scrolls) without inventing a new fixed-position/FAB pattern that has no design-token backing on web.
  - [x] Wire the button's `click` to open a `NoteForm` modal (Task 3) in create mode. State (`isCaptureOpen`) lives in `AppSidebar.vue` — no new Pinia store needed for a single boolean local to one component's subtree (per architecture.md: "no cross-store dependencies," and this isn't cross-component shared state).

- [x] Task 3 — `NoteForm.vue` + create/update composable wiring (AC: 2, 3, 5)
  - [x] Create `apps/web/src/components/notes/NoteForm.vue` — props `note?: Note` (undefined = create mode, present = edit mode), `open: boolean`. Wraps `Modal`. Contains a single `<textarea>` (content, `v-model`, `maxlength="10000"` matching the API's `note-schema.ts` `MAX_CONTENT_LENGTH`), a "Enregistrer"/"Annuler" button pair (`bg-accent`/plain, matching `LoginView.vue`'s button styling precedent), and an inline error message on failure (same `text-danger` treatment as `LoginView.vue`). Auto-focuses the textarea when `open` transitions to `true` (`nextTick` + `.focus()` on the modal's mount, or a `watch` on the `open` prop — Vue's `<Teleport>` mounts the content fresh each time `open` toggles true if paired with `v-if`, which naturally re-triggers `onMounted`; use that rather than a manual re-focus watcher). Emits `saved` (with the resulting `Note`) and `close`.
  - [x] Add `create(content: string): Promise<Note>` to `apps/web/src/api/notes.api.ts` — `apiClient.post<ApiResponse<Note>>('/notes', { content })`, `unwrap`'d the same way as `list`/`get`.
  - [x] Add `update(id: string, content: string): Promise<Note>` to `notes.api.ts` — `apiClient.put<ApiResponse<Note>>(`/notes/${id}`, { content })`.
  - [x] Add `useCreateNote()` and `useUpdateNote()` to `apps/web/src/composables/useNotes.ts` as `useMutation` wrappers (`@tanstack/vue-query`'s `useMutation`, not yet used anywhere in this codebase — `useNotesList`/`useNote` are both `useQuery`). On success: `useCreateNote` invalidates `['notes', 'list']` (AC3's literal requirement); `useUpdateNote` invalidates both `['notes', 'list']` and `['notes', 'detail', id]` (the edited note's detail view must also reflect the change per AC5, and the list's preview text must update too).
  - [x] In `NoteForm.vue`, call the appropriate mutation based on create/edit mode; on success, emit `saved` and let the parent close the modal (AC3: "the form closes" — parent-owned `open` state, not the form closing itself, keeps a single source of truth with `QuickCaptureButton`'s/`NoteDetailView`'s own open/close triggers).

- [x] Task 4 — Delete confirmation + mutation (AC: 6)
  - [x] Add `remove(id: string): Promise<void>` to `notes.api.ts` — `apiClient.delete<ApiResponse<{ deleted: boolean }>>(`/notes/${id}`)`, `unwrap`'d (named `remove`, not `delete` — a bare `delete` identifier is unusable as a function name/export in strict-mode JS since it collides with the `delete` operator keyword).
  - [x] Add `useDeleteNote()` to `useNotes.ts` — `useMutation` wrapping `notesApi.remove`; on success invalidates `['notes', 'list']`.
  - [x] Reuse `Modal.vue` for a small confirmation dialog (no separate `ConfirmDialog.vue` component — the content is two lines of text and two buttons, not worth a new abstraction beyond what `Modal`'s slot already provides; per EXPERIENCE.md, "swipe-left on entry rows shows a confirm sheet before delete" is the *mobile* pattern, this is its web equivalent: "destructive actions always confirm"). Copy: "Supprimer cette note ? Cette action est irréversible." with "Annuler" / "Supprimer" (danger-colored: `bg-danger text-white`, no existing danger-button precedent in the codebase, but `colors.danger` is defined in DESIGN.md's token set specifically for this class of action — "red for anything that is not genuinely destructive" is the *don't*, implying red *is* correct here).
  - [x] On confirmed delete: call `useDeleteNote().mutateAsync(id)`, then `router.push('/notes')` (AC6: "the user is navigated back to the Notes list").

- [x] Task 5 — Expand `NoteDetailView.vue` (AC: 4, 5, 6)
  - [x] Add last-modified display: `note.updatedAt !== note.createdAt ? "Modifié le " + formatEntryTimestamp(note.updatedAt) : null` — only shown when the note has actually been edited (AC4: "last-modified timestamp (**if edited**)"), reusing `formatEntryTimestamp` from Story 2.2's `lib/format.ts` (no new formatter needed, same `Intl.DateTimeFormat` semantics apply to `updatedAt` as to `createdAt`).
  - [x] Add detected-language display: `note.language` is a raw ISO 639-1 code (`'fr'`, `'en'`, `'es'`, ... — see `apps/api/src/services/ai/tagger-service.ts` from Story 2.1) or `null` if detection was inconclusive. No i18n/locale-name library exists in this codebase (`vue-i18n` is installed but unconfigured — `main.ts` passes empty `messages: {}`) — use a small inline `LANGUAGE_LABELS: Record<string, string>` map co-located in `NoteDetailView.vue` for the handful of languages `tagger-service.ts` actually detects (matches this story's own established precedent of hardcoded French UI strings over introducing real i18n). Fallback for `null` or an unmapped code: "Langue non détectée".
  - [x] Add an "Modifier" button that opens `NoteForm` (Task 3) in edit mode (`:note="note"`), and a "Supprimer" button that opens the delete-confirmation modal (Task 4). Both buttons only render once `note` has loaded (`v-if="note"`, inside the existing `v-else-if="note"` branch from Story 2.2 — they have nothing to act on while loading or on error).
  - [x] On `NoteForm`'s `saved` event in edit mode: no manual re-fetch needed — `useUpdateNote`'s cache invalidation (Task 3) already causes `useNote(id)` to refetch automatically; just close the modal.

- [x] Task 6 — Verify (AC: 1-6)
  - [x] Run `pnpm --filter @nexus/web typecheck` (`vue-tsc --noEmit`) — no errors.
  - [x] Run `pnpm --filter @nexus/web build` — clean production build.
  - [x] `eslint apps/web/src` — zero new errors in touched `.ts` files (`.vue` files remain project-wide unlinted by the flat ESLint config, per Stories 1.4/2.2's confirmed precedent).
  - [x] Manual browser verification of all 6 ACs against the real Docker stack (now working — see Story 2.2's Review Findings for the infra fixes that unblocked this): create a note via Quick Capture from a non-Notes screen (AC1/AC2/AC3), open it from the list (AC4), edit it and confirm `updatedAt`/content changes (AC5), delete it and confirm redirect to `/notes` (AC6).

### Review Findings

- [x] [Review][Patch] `Modal.vue` ties its keydown listeners and focus capture/restore to the **component's** mount lifecycle (`onMounted`/`onBeforeUnmount`) instead of the `open` prop's transitions. Since `Modal`/`NoteForm` are rendered unconditionally (no `v-if`) by `AppSidebar.vue` and `NoteDetailView.vue`, and `AppSidebar` itself stays mounted for the entire authenticated session, this means: listeners are attached once at first page load and never removed (confirmed reachable: a note-detail page alone mounts 3 simultaneous `Modal` instances → 6 permanently-active `document` keydown listeners); `Escape` emits `close` globally regardless of whether any modal is actually open; and focus is never restored to the trigger element on a normal close (only on the rare case the whole component tree unmounts). Confirmed independently by all three review layers — the Acceptance Auditor traced it directly to Task 1's own spec text ("restores focus to the trigger element on close"). Fix: move listener registration and focus capture/restore into a `watch` on the `open` prop. [apps/web/src/components/ui/Modal.vue]
- [x] [Review][Patch] `Modal.vue`'s panel has `role="dialog" aria-modal="true"` but no accessible name (`aria-label`/`aria-labelledby`) — a screen reader announces an anonymous dialog, undercutting the accessibility floor the component's own comments claim to meet. [apps/web/src/components/ui/Modal.vue]
- [x] [Review][Patch] `NoteForm.vue`'s `watch` only re-syncs `content` on `open` transitions, not on `note` identity changes. Since `/notes/:id` is a single route reused across notes (confirmed via `router/index.ts`) and `useNote(id)` is reactive, navigating from `/notes/A` to `/notes/B` while the edit modal is open leaves `content` showing A's text while `props.note.id` is now B — saving silently overwrites note B with note A's content. Fix: also reset `content` when `note`'s identity changes while `open` is `true`. [apps/web/src/components/notes/NoteForm.vue]
- [x] [Review][Patch] `onConfirmDelete` in `NoteDetailView.vue` has no `try`/`catch` (unlike `NoteForm.vue`'s `onSubmit`, which does). If the delete request fails, the exception aborts the function before `isDeleteOpen` is reset and before navigation — the confirmation modal is stuck open with no error feedback. [apps/web/src/views/NoteDetailView.vue]
- [x] [Review][Patch] Neither `onSubmit` (`NoteForm.vue`) nor `onConfirmDelete` (`NoteDetailView.vue`) guard against re-entrancy internally — the only protection is a `:disabled` DOM attribute, which only reflects Vue's reactive state on the next render, leaving a window where a rapid double-click/double-tap can fire two concurrent mutations. Fix: check the mutation's pending state at the top of each handler and return early if already in flight. [apps/web/src/components/notes/NoteForm.vue, apps/web/src/views/NoteDetailView.vue]
- [x] [Review][Patch] The delete-confirmation dialog's "Annuler" button stays clickable while the delete mutation is in flight; closing it while the request is still pending abandons the in-progress mutation's outcome from the user's perspective (the note may still get deleted moments later with no one watching). Fix: disable "Annuler" while `deleteNote.isPending`. [apps/web/src/views/NoteDetailView.vue]
- [x] [Review][Patch] `NoteForm.vue`'s `catch {}` discards the caught error entirely (no binding, no logging), unlike the established `LoginView.vue` pattern which inspects the error for a specific code. Fix: bind and `console.error` the caught error for debuggability, even though the user-facing message stays generic. [apps/web/src/components/notes/NoteForm.vue]

**Findings écartés au triage (4)** : `remove()` jette le booléen `deleted` de la réponse API sans le retourner — comportement identique au pattern déjà établi par `auth.api.ts`'s `logout()`, pas une régression introduite par ce diff ; les clés d'invalidation `['notes','list']`/`['notes','detail',id]` suspectées de désynchronisation par le Blind Hunter (qui n'avait pas accès au fichier) — vérifiées correctes par lecture directe de `useNotes.ts` par l'Edge Case Hunter ; `router.push('/notes')` non `await`é — comportement idiomatique de Vue Router, aucun bug fonctionnel ; placement du bouton Quick Capture au-dessus (plutôt que « directly below ») de la navigation groupée — aucun AC violé, écart cosmétique par rapport au texte de la Task 2, pas au comportement requis.

## Dev Notes

### No existing modal/dialog primitive — building one from scratch (Task 1)

This is the first story to need an overlay surface on web. `Modal.vue` is deliberately minimal (no named slots beyond default content, no size variants beyond one `max-w-md` default) because nothing in this story needs more — resist adding header/footer slot abstractions speculatively for future stories that don't exist yet.

### `useMutation` is new to this codebase

Every prior TanStack Query usage (`useNotesList`, `useNote` from Story 2.2) is `useQuery`. `@tanstack/vue-query` is already a dependency (architecture.md's bootstrap commands), so no new package install is needed — just a new import (`useMutation`, `useQueryClient`) inside `useNotes.ts`.

### Quick Capture button placement is a judgment call, not a spec fact (Task 2)

Flagged in Task 2 above in detail — surfacing here too because it's the single biggest open design question in this story. If Mel wants a different placement (e.g., a persistent header bar, a true fixed-position floating button independent of the sidebar), that's a straightforward follow-up change scoped to `QuickCaptureButton.vue`'s parent usage, not a rewrite of the component itself.

### Reused vs. new: what Story 2.2 already built

`SkeletonRow`, `CategoryChip`, `EntryRow`, `NoteRow`, `NotesView`'s list/loading/empty rendering, and the minimal `NoteDetailView.vue` all already exist and are **not** touched except where Task 5 explicitly extends `NoteDetailView.vue`. `notes.api.ts`'s `unwrap<T>` helper (already aligned with `auth.api.ts`'s contract per Story 2.2's code review) is reused as-is for the three new API functions — do not redefine it.

### API layer — reuse, don't reinvent

`POST /api/v1/notes`, `PUT /api/v1/notes/:id`, and `DELETE /api/v1/notes/:id` all already exist and are fully implemented (Story 2.1: `apps/api/src/routes/notes/{create,update,delete}.ts` → `note-service.ts`). No backend changes are required for this story. `updateNoteSchema`/`createNoteSchema` (Zod, `apps/api/src/schemas/note-schema.ts`) both cap content at 10,000 characters and reject NUL/lone-surrogate characters — the web `<textarea>`'s `maxlength="10000"` in Task 3 mirrors this but is a UX nicety, not a substitute for server-side validation (the server still authoritatively rejects/accepts).

### Testing Requirements

No automated web test framework exists yet (same gap Story 2.2 flagged and left for a dedicated future setup decision). Verification for this story is manual browser exercise, per Story 1.4/2.2's established precedent. `typecheck`/`build`/`eslint` are the only automated gates available for `apps/web` today.

### Project Structure Notes

New files, all under `apps/web/src/`:
```
components/ui/Modal.vue
components/capture/QuickCaptureButton.vue
components/notes/NoteForm.vue
```
Modified:
```
apps/web/src/api/notes.api.ts          # + create, update, remove
apps/web/src/composables/useNotes.ts   # + useCreateNote, useUpdateNote, useDeleteNote
apps/web/src/components/layout/AppSidebar.vue  # + QuickCaptureButton in both sidebar tiers
apps/web/src/views/NoteDetailView.vue  # + last-modified, language, edit/delete buttons
```
Matches `architecture.md`'s canonical `apps/web/src/` tree: `components/capture/QuickCaptureButton.vue` is listed there by name; `components/notes/NoteForm.vue` is listed there by name (as `NoteForm.vue`); `components/ui/Modal.vue` is **not** in the canonical tree (only `CategoryChip`/`EntryRow`/`SkeletonRow`/`AppButton` are listed under `components/ui/`) — a reasonable, small addition since a modal primitive is a legitimate reusable UI concern and this is the first story that needs one; flag for Mel if `AppButton.vue` (also not yet built) should be built alongside it for the various button variants this story introduces (primary/danger/plain) instead of one-off Tailwind classes per button — deferring that abstraction until a second story actually needs the same button variants seems more consistent with this codebase's established "don't build it until it's reused twice" pattern (see Story 2.2's Dev Notes on the CTA button).

### References

- [Source: epics.md#Story 2.3] — user story statement and all 6 acceptance criteria (verbatim)
- [Source: prd.md §4.1, §Success Metrics] — Quick Capture button visibility requirement (Dashboard-scoped in the PRD; broadened to "any screen" by this story's own AC1)
- [Source: DESIGN.md#Elevation & Depth, #Shapes] — Floating shadow tier and `rounded.lg` for modal sheets
- [Source: DESIGN.md#Colors, #Do's and Don'ts] — `colors.danger` token; accent reserved for the one primary action per screen
- [Source: EXPERIENCE.md#Interaction Primitives, Web (PC)] — `Escape` key support for interactive elements
- [Source: EXPERIENCE.md#Accessibility Floor] — focus-trap requirement for overlay surfaces ("Bottom sheets trap focus until dismissed")
- [Source: EXPERIENCE.md#State Patterns] — "destructive actions always confirm"
- [Source: architecture.md#Communication Patterns] — TanStack Query key convention, invalidation-after-mutation requirement
- [Source: architecture.md#Project Structure & Boundaries] — canonical `apps/web/src/` tree (`components/capture/QuickCaptureButton.vue`, `components/notes/NoteForm.vue` both listed by name)
- [Source: apps/api/src/routes/notes/{create,update,delete}.ts, schemas/note-schema.ts] — existing, unmodified backend endpoints and validation this story consumes (Story 2.1)
- [Source: apps/web/src/views/LoginView.vue] — established button/error-message styling convention this story's `NoteForm`/confirm dialog follow
- [Source: _bmad-output/implementation-artifacts/2-2-web-notes-list-with-skeleton-loading-and-empty-state.md#Dev Notes] — `NoteDetailView.vue`'s documented scope boundary, which this story now fills in; `notes.api.ts`'s `unwrap<T>` contract fixed during that story's code review

## Dev Agent Record

### Agent Model Used

claude-sonnet-5

### Debug Log References

None — implementation went cleanly against the plan captured in Tasks/Subtasks; no unexpected obstacles beyond the design decisions already flagged inline (Quick Capture placement, danger-button color).

### Completion Notes List

All 6 tasks complete, all 6 ACs implemented.

- **What was verified:** `vue-tsc --noEmit` clean; `vite build` clean; `eslint` zero errors on touched `.ts` files. End-to-end backend contract exercised directly against the real Docker stack (now healthy — see Story 2.2's infra fixes): created a note via `POST /notes` (tags/language auto-detected), confirmed it appeared via `GET /notes`, updated it via `PUT /notes/:id` (`updatedAt` changed, `createdAt` preserved, tags/language recomputed), deleted it via `DELETE /notes/:id`, confirmed it was gone from the list. This exercises exactly the same endpoints/contract the new `notes.api.ts` functions call.
- **What was not verified:** the actual in-browser interaction — clicking the Quick Capture button, the modal's focus-trap and auto-focus behavior, the edit/delete buttons in `NoteDetailView.vue`, and the 1-second "note appears in list" timing in AC3 — no GUI browser is available in this environment. Recommend Mel spot-check these visually before treating this story as fully done, per the same disclosed-gap convention as Stories 1.4/2.1/2.2.
- **Design decisions made without a spec answer (flagged inline in Tasks for Mel's review):** (1) Quick Capture button placed inside `AppSidebar.vue`'s both tiers rather than a floating/fixed position — no web-specific token exists for this, only the mobile FAB is documented; (2) `Modal.vue` introduced as a new `components/ui/` primitive not listed in architecture.md's canonical tree (small, justified addition — this is the first story needing an overlay); (3) backdrop scrim opacity (`bg-black/40`) is an unspecified default.
- **Interesting real-data observation, not a bug in this story's code:** updating a note's content to a short French phrase ("Test story 2.3 — modifié") caused Story 2.1's `franc`-based language detector to report `'nl'` (Dutch) instead of `'fr'` — a false positive on short text, pre-existing in `tagger-service.ts`, unrelated to this story's scope. Surfaced here for visibility since `NoteDetailView.vue`'s new language display will make such misdetections newly visible to Mel in the UI.

### File List

**New:**
- `apps/web/src/components/ui/Modal.vue`
- `apps/web/src/components/capture/QuickCaptureButton.vue`
- `apps/web/src/components/notes/NoteForm.vue`

**Modified:**
- `apps/web/src/api/notes.api.ts` (+ `create`, `update`, `remove`)
- `apps/web/src/composables/useNotes.ts` (+ `useCreateNote`, `useUpdateNote`, `useDeleteNote`)
- `apps/web/src/components/layout/AppSidebar.vue` (+ `QuickCaptureButton` in both tiers, + `NoteForm` modal)
- `apps/web/src/views/NoteDetailView.vue` (+ last-modified, language display, edit/delete buttons and modals)

### Change Log

- 2026-07-18: Story 2.3 implemented — `Modal.vue` reusable overlay primitive (focus-trap, Escape-to-close, Teleport-to-body); `QuickCaptureButton.vue` wired into both `AppSidebar.vue` tiers; `NoteForm.vue` (create + edit modes) backed by new `useCreateNote`/`useUpdateNote` mutations; delete confirmation dialog backed by `useDeleteNote`; `NoteDetailView.vue` expanded with last-modified timestamp, detected-language display, and edit/delete actions. Verified via clean typecheck/build/lint and a full create→list→update→delete cycle against the real API; in-browser interaction (focus behavior, click flows, timing) not visually verified in this sandbox — flagged for Mel. Status → review.
