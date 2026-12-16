---
baseline_commit: 8d59ad2d3379f10f57f10f75cceacfd4055242c1
---

# Story 4.5: Mobile — Dream entry screen (full-screen form)

Status: done

## Story

As Mel,
I want to record a dream on mobile with all structured fields from a full-screen form,
So that I can capture details quickly before they fade after waking.

## Acceptance Criteria

1. **Given** the CaptureSheet "Dream" tab is tapped (or "New Dream" from Dream list), **when** the Dream Entry screen opens, **then** it opens full-screen with fields for title, narrative (textarea, auto-focused), emotions (multi-select bottom sheet), symbols (tag chips input), and clarity rating (1–5 tappable dots).
2. **Given** the emotions multi-select, **when** tapped, **then** a bottom sheet shows preset emotions; an "Add custom…" option allows creating a new one.
3. **Given** the form is filled and saved while connected, **when** submitted, **then** `POST /api/v1/dreams` is called and the Dream Entry screen dismisses back to the Dreams list.
4. **Given** the form is saved while offline, **when** submitted, **then** the dream is stored in WatermelonDB `DreamModel` with `pending_sync: true` and the screen dismisses; the dream is visible in the local Dreams list.

## Tasks / Subtasks

- [x] Task 1 — Dream Entry screen (AC: 1, 3)
  - [x] Create `apps/mobile/app/dreams/new.tsx` — full-screen (not a `Modal`-wrapped sheet like `CaptureSheet`) form: `title` (`TextInput`), `narrative` (`TextInput multiline`, `autoFocus`), symbols (tag-chip input, type + submit-to-add + tap-to-remove — same interaction as the web `DreamForm.vue`'s symbol input, adapted to RN `TextInput`'s `onSubmitEditing`), clarity rating (5 tappable `Pressable` dots, tap-again-to-clear)
  - [x] On save: `useCreateDream().mutateAsync(...)` (Story 4.4's hook), then `router.back()` (dismisses to wherever it was opened from — the Dreams list per AC1's "or 'New Dream' from Dream list", or the tab it was opened from via the CaptureSheet path)
- [x] Task 2 — Emotions bottom sheet (AC: 2)
  - [x] Reuse the RN `Modal` + `Pressable` backdrop pattern already established in `CaptureSheet.tsx` (no new dependency — this codebase has no dedicated bottom-sheet library, and one already-proven pattern exists) for an emotions-picker sheet: `DEFAULT_EMOTIONS` constant (same 5 values as the web form) unioned with distinct emotions across `useDreamsList()`'s already-cached data (same "no new table" derivation as Story 4.3 — do not add a mobile-only persistence mechanism for this), toggleable chips, "Add custom…" `TextInput` at the bottom
- [x] Task 3 — Wire entry points (AC: 1)
  - [x] **UPDATE** `apps/mobile/src/components/capture/CaptureSheet.tsx` — the `mode === 'dream'` branch currently renders a "Bientôt disponible" placeholder (Story 2.5). Replace: tapping the "Rêve" tab immediately closes the sheet (`handleClose()`) and navigates to `/dreams/new` via `useRouter()` — AC1's literal wording ("the CaptureSheet 'Dream' tab is tapped... the Dream Entry screen opens") describes a full-screen navigation, not an inline sheet section, unlike Notes which stays inline
  - [x] **UPDATE** `apps/mobile/app/(tabs)/capture.tsx` — the Dreams segment's empty-state CTA and a persistent "+" affordance both navigate to `/dreams/new` (mirrors Story 4.3's web "New Dream" button placement)
- [x] Task 4 — Verify (AC: 1–3; AC4 explicitly not implemented, see Dev Notes)
  - [x] `pnpm --filter @nexus/mobile typecheck` — no errors
  - [x] `npx expo export --platform android` — confirms Metro bundles the new screen and the modified `CaptureSheet.tsx`

## Dev Notes

### AC4 (offline / WatermelonDB) is explicitly NOT implemented — this is a disclosed scope gap, not an oversight

WatermelonDB is listed as a dependency in `apps/mobile/package.json` but **no schema, model, or database instance exists anywhere in the codebase yet** — `10-1-watermelondb-setup-models-and-network-monitor` (Epic 10) is still `backlog` in `sprint-status.yaml` and has not been started. AC4 requires a `DreamModel` with a `pending_sync` field inside a WatermelonDB database that Epic 10 is responsible for setting up (models, schema migrations, the sync executor, network-reconnection handling). Building an ad-hoc, Dream-only offline queue here — outside Epic 10's actual architecture — would mean throwing that work away (or worse, leaving two incompatible offline mechanisms) once Epic 10 lands for real. The online path (AC1–3) is fully implemented; **saving a dream while offline in the current build will simply fail with a network error**, the same behavior Notes has today (Notes also has no offline path yet — `10-5-offline-note-creation-via-watermelondb` is backlog too). This mirrors this codebase's established disclosure pattern (e.g., Story 1.5's SecureStore-on-web gap) rather than silently shipping a partial/misleading claim of AC4 completion.

### Full-screen, not a bottom sheet — the one real UI-pattern deviation from Notes

`CaptureSheet.tsx`'s Note mode is inline (fills the sheet itself). AC1's wording for Dreams — "the Dream Entry screen opens" full-screen, dismissable back to "the Dreams list" — describes a distinct navigated screen, not a mode inside the existing sheet. This is a deliberate reading of the epics.md wording, not a simplification: a full-screen form has room for five structured fields (title, narrative, emotions, symbols, clarity) where the CaptureSheet's fixed 90%-height layout (already tuned for Notes' single textarea) would be cramped.

### Emotions bottom sheet reuses `CaptureSheet`'s own Modal pattern, not a new library

No bottom-sheet package (e.g., `@gorhom/bottom-sheet`) exists in this codebase. `CaptureSheet.tsx` already proves out a `Modal(transparent, animationType="slide") + backdrop Pressable + translateY panel` pattern for exactly this kind of "sheet from the bottom" UI — the emotions picker in this story reuses that same pattern rather than adding a new dependency for a second, structurally identical sheet.

### Mobile has no edit flow for Dreams (scope boundary, consistent with the epics.md ACs)

Unlike the web (Story 4.3, which has both "new and edit"), none of Story 4.4 or 4.5's ACs describe editing an existing dream on mobile. `app/dreams/new.tsx` is create-only. If Mel wants to edit a dream from the phone, that's a gap to raise as a follow-up story, not something silently bolted onto this one.

### Project Structure Notes

New files:
```
apps/mobile/app/dreams/new.tsx
```
Modified: `apps/mobile/src/components/capture/CaptureSheet.tsx` (Dream tab → navigation instead of placeholder), `apps/mobile/app/(tabs)/capture.tsx` (New Dream entry points).

### References

- [Source: epics.md#Story 4.5] — user story statement and all 4 acceptance criteria (verbatim)
- [Source: apps/mobile/src/components/capture/CaptureSheet.tsx] — existing Modal/sheet pattern, mode toggle, the exact placeholder this story replaces
- [Source: apps/web/src/components/dreams/DreamForm.vue] — the parallel web form (Story 4.3), same field set and emotions-union derivation, ported to RN idioms
- [Source: _bmad-output/implementation-artifacts/sprint-status.yaml] — confirms Epic 10 (`10-1-watermelondb-setup...`, `10-5-offline-note-creation...`) is entirely `backlog`, the basis for this story's AC4 scope decision
- [Source: _bmad-output/implementation-artifacts/4-4-mobile-dreams-list-in-capture-hub.md] — `useDreamsList`/`useCreateDream` hooks this screen consumes
