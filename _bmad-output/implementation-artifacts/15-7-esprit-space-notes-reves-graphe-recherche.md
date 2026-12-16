---
baseline_commit: 794b424997a2fa30823f3b6abc7deca4e83f4fdf
---

# Story 15.7: Esprit space — Notes · Rêves · Graphe · Recherche

Status: done

## Story

As Mel,
I want Esprit to be the calm place for my thoughts — a compose field where a tap writes and the mic dictates, my notes and dreams as clean rows, the graph and the search one sub-tab away —
so that capturing and finding an idea is as quick as in a notes app (PRD counter-metric, DL-V2-14/18/19, key-screens-1 → Esprit → Notes).

**Scope:** Esprit already has its sub-tabs and panes since 15.2 (compose row, notes/dreams lists moved from Capture, graph and search panes). This story finishes the v2 look and behaviour. Mobile only; no API change.

## Acceptance Criteria

1. **Compose field (DESIGN.md → Compose field, EXPERIENCE.md → Compose field):** a `surfaceRaised` card with hairline and radius 14 at the top of Notes: the placeholder "Nouvelle note…" (tap → capture sheet, text mode, keyboard up) and an outline **mic** button on the right in `accentText` (separate 48 dp target, TalkBack "Dicter une note") that opens the capture sheet **and starts recording right away** (same permission flow as the sheet's own mic). Rêves keeps its "Nouveau rêve…" row, restyled the same way (pen icon → `/dreams/new`).
2. **Note rows (DESIGN.md → List row):** content (1 line, `inkPrimary` 15) over a meta line "aujourd'hui 11:02 · note vocale" / tags (`inkSecondary` 12); up to 2 neutral tag chips kept; pending transcription reads "Transcription en attente…" in italic; hairline under each row; 16 px side margins. **Dream rows** same pattern: title (or first narrative line) over "date · clarté ●●●○○" when a clarity is set.
3. **Esprit header:** a search icon button (48 dp, "Rechercher") in the space header switches to the Recherche sub-tab and focuses its field (EXPERIENCE.md → Surface inventory: "the search icon in Esprit's header").
4. **Recherche:** the field restyled like the Menu search (`surfaceOverlay`, radius 12, search icon, 48 dp); results as list rows (type label "Note" / "Rêve" as neutral chip, snippet with matches in **bold `inkPrimary`**, date); offline copy unchanged.
5. **Graphe:** the canvas sits on `surfaceBase` (no `surfaceRaised` slab), the filter bar restyled with `SegmentedControl` (Tout · Notes · Rêves); nodes keep series 1 / 4 (15.1); offline copy unchanged.
6. **Chat stays hidden** (DL-V2-19): no entry point is added.
7. French, "tu", tokens only, `accentText` for orange text/icons, TalkBack labels, ≥ 48 dp targets.
8. `tsc` clean; Prettier only on new files and Prettier-clean files; Android bundle OK. JS only.

## Tasks / Subtasks

- [x] T1 — `ComposeField` component (text part + mic button) used by `NotesPane`; `CaptureSheet` gets `startVoice?: boolean`, forwarded to `VoiceRecorder` as `autoStart` (start once per opening). (AC 1)
- [x] T2 — Notes / Dreams rows restyled (list row pattern). (AC 2)
- [x] T3 — Esprit header search button + focus request to `SearchPane` (prop `focusKey`). (AC 3)
- [x] T4 — `SearchPane` field + result rows restyle. (AC 4)
- [x] T5 — `GraphPane` background + `GraphFilterBar` → `SegmentedControl`. (AC 5)
- [x] T6 — Verify. (AC 6–8)

## Dev Notes

- Sources: key-screens-1 (Esprit → Notes), DESIGN.md (Compose field, List row, Menu search), EXPERIENCE.md (Compose field, Surface inventory rows Notes / Dreams / Graph / Search / Chat), DL-V2-14/18/19.
- Existing: `NotesPane` / `DreamsPane` / `GraphPane` / `SearchPane` (15.2), `CaptureSheet({ open, onClose })` with `VoiceRecorder({ isOpen, disabled, onRecorded, onError })` (its `startRecording` handles permissions), `EntryRow`, `CategoryChip` (neutral since 15.1), `formatEntryTimestamp`, `GraphFilterBar({ value, onChange })`, `SegmentedControl` (15.2).
- `SearchPane` is controlled by Esprit (15.2 review): add an optional `focusKey` that focuses the field when it changes.

## Code Review (1 read-only reviewer: bugs + edge cases + AC — 2026-09-24)

AC 2 partial, AC 4 not met before fixes; focusKey ordering and autoStart timing verified correct.

**Fixed:**
- [x] Search results had no date (AC 4) → `formatEntryTimestamp(createdAt)` under the snippet and in the spoken label.
- [x] Notes / Rêves rows at 8 px while the compose field is at 16 → list content padding 8 (+ EntryRow 8 = 16).
- [x] **Orphan recording**: on Android the sheet's `Modal` unmounts `VoiceRecorder` on close, so the "closed while recording" effect never ran — a backdrop tap during a dictation left the recording running and its file in `document/` (pre-existing, made likelier by the direct mic) → unmount cleanup stops the recorder and deletes the file.
- [x] Closing while a start was still awaiting → no `record()` and no "Erreur d'enregistrement." alert once unmounted.
- [x] Lint nits: `FILTERS` moved after the imports, unused `theme` / styles removed, the control-character regex replaced by split/join on the sentinels.

**Deferred:** switching the capture sheet to "Rêve" during a dictation discards the audio without confirmation (the recording state lives inside `VoiceRecorder`; lifting it is larger than this story) — no orphan file thanks to the cleanup above.
**Info:** `focus()` right after mount may not raise the keyboard on some Android devices — check on device.

## Dev Agent Record

### Agent Model Used

Claude Opus 5.5 (claude-opus-5-5) — bmad-dev-story, 2026-09-24

### Debug Log References

- `tsc` exit 0; Android bundle 3911 modules. JS only.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created
- `ComposeField` (DESIGN.md → Compose field): text part (tap = write) + its own 48 dp icon button. Notes: "Nouvelle note…" → capture sheet in text mode; mic ("Dicter une note") → capture sheet with `startVoice`, forwarded to `VoiceRecorder` as `autoStart` (calls the same `startRecording`, permission flow and double-start guard included; the text field does not auto-focus in that mode). Rêves: "Nouveau rêve…" + pen → `/dreams/new`.
- `DreamsPane` split into wrapper (compose field) + `DreamsList` (its own loading/error/empty states), like `NotesPane` in the 15.2 review — the compose field no longer disappears while loading. Dream rows: the redundant "Rêve" chip removed; meta "date · clarté ●●●○○" when set.
- Esprit header: search button → Recherche sub-tab + `focusKey` (focuses the field); reset when leaving Recherche so coming back by hand never opens the keyboard (15.2 review decision).
- `SearchPane`: field in a `surfaceOverlay` box with a search icon (Menu style, 48 dp); matches bold `inkPrimary` without background; result rows are buttons with a spoken label.
- `GraphPane`: `surfaceBase` background; filter = `SegmentedControl` (Tout · Notes · Rêves); `GraphFilterBar` deleted (no other user).
- Note rows kept as `EntryRow` (v2 since 15.1) with their neutral tag chips — the note entity has no voice flag, so "note vocale" is not shown in the meta line.
- Chat stays hidden (DL-V2-19).
- Formatting: `SearchPane` (moved from the not-Prettier-clean `search.tsx`) was Prettier-formatted — its diff includes formatting-only lines.
- **Not verified by me:** on device (Mel), in particular the mic auto-start permission prompt.

### File List

- apps/mobile/app/(tabs)/esprit.tsx
- apps/mobile/src/components/capture/CaptureSheet.tsx
- apps/mobile/src/components/capture/VoiceRecorder.tsx
- (new) apps/mobile/src/components/esprit/ComposeField.tsx
- apps/mobile/src/components/esprit/DreamsPane.tsx
- apps/mobile/src/components/esprit/GraphPane.tsx
- apps/mobile/src/components/esprit/NotesPane.tsx
- apps/mobile/src/components/esprit/SearchPane.tsx
- (deleted) apps/mobile/src/components/graph/GraphFilterBar.tsx
- _bmad-output/implementation-artifacts/15-7-esprit-space-notes-reves-graphe-recherche.md
- _bmad-output/implementation-artifacts/sprint-status.yaml

## Change Log

- 2026-09-24 — Story 15.7 implemented: compose field with direct dictation, dream rows, Esprit search button, search and graph restyle.
- 2026-09-24 — Code review: 5 findings fixed (search date, margins, orphan recording, late alert, lint), 1 deferred. Status → done.
