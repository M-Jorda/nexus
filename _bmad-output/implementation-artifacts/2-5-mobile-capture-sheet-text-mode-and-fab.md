---
baseline_commit: 091045242035c777a4bd18b664a5c7df930a8b7f
context:
  - _bmad-output/planning-artifacts/architecture.md
  - _bmad-output/planning-artifacts/ux-designs/ux-NEXUS-2026-06-18/DESIGN.md
  - _bmad-output/planning-artifacts/ux-designs/ux-NEXUS-2026-06-18/EXPERIENCE.md
---

# Story 2.5: Mobile — Capture Sheet (text mode) and FAB

Status: in-progress

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As Mel,
I want a floating capture button and bottom sheet that open instantly from any screen,
so that I can create a note in under 5 seconds.

## Acceptance Criteria

1. **Given** any mobile tab, **when** the screen renders, **then** the Quick Capture FAB (56px, accent blue `#4F7FFA`, `rounded.full`) is fixed above the tab bar and visible.
2. **Given** the FAB is tapped, **when** the `CaptureSheet` opens, **then** it slides up to 90% screen height and the text area auto-focuses within 300ms.
3. **Given** the `CaptureSheet` in "Note" mode (default tab), **when** text is entered and the save button is tapped, **then** `POST /api/v1/notes` is called (online) or a WatermelonDB `NoteModel` entry is created (offline), the sheet dismisses, and the note is visible in the Notes list.
4. **Given** the `CaptureSheet` is open, **when** swipe-down is performed or outside the sheet is tapped, **then** the sheet dismisses without saving any content.
5. **Given** the user is in full-screen text edit mode (e.g. Note detail edit screen), **when** that screen is active, **then** the FAB is hidden.
6. **Given** a "Dream" tab toggle at the top of the `CaptureSheet`, **when** tapped, **then** the sheet switches to Dream mode with the structured dream fields (used in Epic 4 Story 4.5).

## Tasks / Subtasks

- [x] Task 1 — Scope check against unbuilt dependencies (no code, read this before anything else)
  - [x] **Offline path (AC3's "or a WatermelonDB `NoteModel` entry is created (offline)"): out of scope.** `@nozbe/watermelondb` is a dependency (`apps/mobile/package.json`) but confirmed via repo search: no `offline/` directory, no `database.ts`, no `NoteModel` exists anywhere in `apps/mobile/src` — the entire offline layer is Epic 10's explicit scope (`10-1-watermelondb-setup-models-and-network-monitor`, `10-5-offline-note-creation-via-watermelondb`, both `backlog`). Building WatermelonDB setup as a side effect of a capture-sheet story would silently absorb two epics' worth of unplanned work. This story implements the **online path only** — `POST /api/v1/notes`, matching the app's current online-only reality (no network-monitor/offline-queue infrastructure exists to fall back to). Flag for Mel: AC3's offline clause cannot be satisfied until Epic 10 lands; the online half is fully implemented.
  - [x] **Voice button on the keyboard toolbar (EXPERIENCE.md's `CaptureSheet` component pattern): out of scope.** Epic 3 (Voice Capture & Transcription) is entirely `backlog` — no Whisper client, no recording UI, no audio permissions handling exists anywhere in this codebase. Omit the voice button entirely rather than rendering a disabled/dead icon that implies a feature exists.
  - [x] **Dream mode's structured fields (AC6): out of scope**, exactly as epics.md's own AC6 states ("used in Epic 4 Story 4.5"). The "Dream" tab toggle itself must exist and be tappable (AC6's literal requirement), but switches to a placeholder, not a real form — same scoping pattern as Story 2.4's Dreams segment placeholder.
  - [x] **No bottom-sheet gesture library exists** (`@gorhom/bottom-sheet` or similar — confirmed absent from `package.json`), consistent with Story 2.4's already-documented decision not to add `react-native-gesture-handler`/`react-native-reanimated` as an unplanned dependency. Build `CaptureSheet` on React Native's own built-in `Modal` component (`animationType="slide"`, which natively slides up from the bottom — no custom animation code needed for the *opening* transition) rather than a swipe-gesture library. **Consequence flagged for Mel:** true swipe-down-to-dismiss (AC4's literal gesture) is not implemented without a gesture library; tap-outside-to-dismiss (AC4's other literal clause) is fully implemented. This mirrors Story 2.4's identical, already-accepted long-press-vs-swipe scoping tradeoff — recommend the eventual gesture-library decision (flagged in Story 2.4's Dev Notes) cover both stories' gaps at once rather than solving them piecemeal.

- [x] Task 2 — Read Expo Router / React Native `Modal` docs for this SDK version before writing (per `apps/mobile/AGENTS.md`'s standing mandate)
  - [x] Re-confirm current `Modal` component API (`animationType`, `presentationStyle`, `onRequestClose` — required on Android to handle the hardware back button) and `KeyboardAvoidingView`/`useWindowDimensions` usage against `https://docs.expo.dev/versions/v56.0.0/` if any doubt arises during implementation — do not assume prior RN version behavior.

- [x] Task 3 — `CaptureSheet.tsx` component (AC: 2, 3, 4, 6)
  - [x] Create `apps/mobile/src/components/capture/CaptureSheet.tsx`. Props: `open: boolean`, emits via `onClose: () => void`. Internal: RN `Modal` (`transparent`, `animationType="slide"`, `visible={open}`, `onRequestClose={onClose}`) containing a backdrop `Pressable` (tap → `onClose`, AC4's tap-outside-dismiss) behind a sheet `View` pinned to the bottom at `90%` of `useWindowDimensions().height` (AC2's literal "90% screen height"), `rounded.lg` top corners per DESIGN.md's modal-sheet radius token, `backgroundColor` = `surface-raised` hex (`#FFFFFF` light — no dark-mode handling exists anywhere in this codebase yet, matching every other mobile screen's current state; not introduced here either).
  - [x] Mode toggle at the top: "Note" (default, `useState<'note' | 'dream'>('note')`) / "Rêve" tabs — same visual pattern (`Pressable` + `accessibilityRole="tab"` + `accessibilityState`) as Story 2.4's Capture Hub segmented control, for consistency within the same screen family.
  - [x] Note mode: a `TextInput` (`multiline`, `autoFocus` — RN's `TextInput` `autoFocus` prop plus the `Modal`'s own mount timing satisfies AC2's "auto-focuses within 300ms," since the `Modal` only mounts its content when `visible` flips true), wrapped in `KeyboardAvoidingView` (`behavior={Platform.OS === 'ios' ? 'padding' : undefined}`) so the keyboard doesn't cover the input on iOS. A "Enregistrer" button (disabled while empty or while the mutation is pending) and an implicit "Annuler" via the existing backdrop-tap (**correction, caught in code review:** not "FAB-retap" as originally written here — the FAB is hidden while the sheet is open per Task 5/AC5, so it cannot be retapped; backdrop-tap is the only implicit-cancel path).
  - [x] Dream mode: a single centered placeholder ("Bientôt disponible" — same copy as Story 2.4's Dreams segment placeholder, for consistency), no form fields.
  - [x] On successful save: call `onClose()` (AC3's "the sheet dismisses") and reset internal `content` state so the next open starts blank — do not carry stale text into the next capture.

- [x] Task 4 — Create-note mutation (AC: 3)
  - [x] Add `create(content: string): Promise<Note>` to `apps/mobile/src/api/notes.api.ts` (`apiClient.post('/notes', { content })`, `unwrap`'d — same pattern already established for `list`/`get`/`remove` in Story 2.4).
  - [x] Add `useCreateNote()` to `apps/mobile/src/hooks/useNotes.ts` (`useMutation`, invalidates `['notes', 'list']` on success — mirrors web's `useCreateNote` from Story 2.3 exactly, same query key).

- [x] Task 5 — FAB, rendered once across all tabs (AC: 1, 5)
  - [x] Create `apps/mobile/src/components/capture/QuickCaptureFab.tsx` — a `Pressable` circle (56px, `borderRadius: 28`, `backgroundColor: '#4F7FFA'`, DESIGN.md's `quick-capture-fab` token: `shadow: 0 4px 12px rgba(79,127,250,0.35)` — RN shadow via `shadowColor`/`shadowOffset`/`shadowOpacity`/`shadowRadius` on iOS and `elevation` on Android, both needed since RN has no cross-platform CSS-shadow equivalent), centered "+" glyph, `accessibilityRole="button"` `accessibilityLabel="Nouvelle note"`. Emits `onPress`.
  - [x] Render `QuickCaptureFab` + `CaptureSheet` together in `apps/mobile/app/(tabs)/_layout.tsx`, **not** inside any individual tab screen — this is the only layout file rendered across all four tabs (Dashboard/Capture/Santé/Habitudes, though only Dashboard and Capture exist as of Story 2.4; the other two are later epics' scope), matching AC1's "any mobile tab" requirement without duplicating the FAB+sheet pair once per tab. Positioned `position: 'absolute'`, `bottom` offset clearing the tab bar height (RN's `Tabs` from `expo-router` doesn't expose a documented constant for its own height in this SDK version — use a reasonable fixed offset, e.g. `bottom: 90`, and flag for Mel that this may need visual tuning against the real tab bar once run on a device, since it cannot be measured in this sandbox), `right: 24`, `zIndex` above the tab content.
  - [x] **FAB visibility (AC5):** the only "full-screen text edit mode" screen that currently exists anywhere in this app is the `CaptureSheet` itself (mobile has no note-editing screen yet — Story 2.4 built a read-only detail view only, and no story in this epic adds mobile note editing). Hide the FAB whenever `CaptureSheet` is open (`!isSheetOpen`) — this is the only concretely reachable case of AC5 today; flag for Mel that AC5 will need revisiting once a real full-screen mobile edit surface exists in a future story, since the rule as implemented is necessarily narrower than its general spec wording.

- [x] Task 6 — Verify (AC: 1-6)
  - [x] Run `pnpm --filter @nexus/mobile typecheck` (`tsc --noEmit`) — no errors.
  - [x] Same disclosed limitation as Story 2.4: no mobile simulator/device available in this sandbox. Flag for Mel — this story is especially sensitive to actual device behavior (keyboard-avoidance on iOS vs Android, the FAB's `bottom` offset against the real tab bar, the 300ms auto-focus timing, `Modal`'s slide animation feel) in ways `tsc` cannot catch at all.

### Review Findings

- [x] [Review][Patch] `onSave`'s `catch {}` in `CaptureSheet.tsx` is entirely silent — no error feedback, and the mobile `apiClient` has no request timeout, so a stalled network leaves "Enregistrement…" spinning indefinitely with no way to tell success-in-progress apart from failure. Confirmed independently by all three review layers. Fix: show an `Alert.alert` on mutation failure, and add a reasonable timeout to the shared mobile `apiClient` so failures surface instead of hanging forever. [apps/mobile/src/components/capture/CaptureSheet.tsx, apps/mobile/src/api/client.ts]
- [x] [Review][Patch] `onSave` sends raw `content` (not `content.trim()`) to the API, while the disabled-state check uses `content.trim().length === 0` — the validation and the persisted value disagree, so leading/trailing whitespace-only differences can slip through. [apps/mobile/src/components/capture/CaptureSheet.tsx]
- [x] [Review][Patch] `KeyboardAvoidingView`'s `behavior` is `undefined` on Android (`Platform.OS === 'ios' ? 'padding' : undefined`), so nothing prevents the keyboard from covering the `TextInput`/save button on Android. Fix: use `'height'` on Android, matching RN's standard cross-platform pattern. [apps/mobile/src/components/capture/CaptureSheet.tsx]
- [x] [Review][Patch] Neither the sheet nor the FAB account for safe-area insets (notches, gesture-navigation bars) — `react-native-safe-area-context` is already a dependency but unused here. Fix: use `useSafeAreaInsets()` to pad the sheet's bottom and offset the FAB. [apps/mobile/src/components/capture/CaptureSheet.tsx, apps/mobile/src/components/capture/QuickCaptureFab.tsx]
- [x] [Review][Patch] The Note/Dream mode toggle stays interactive while a save is in flight — switching to "Rêve" mid-save hides the only UI showing the pending mutation's outcome. Fix: disable the toggle while `createNote.isPending`. [apps/mobile/src/components/capture/CaptureSheet.tsx]
- [x] [Review][Patch] The mode toggle's two `Pressable`s carry `accessibilityRole="tab"` but their container has no `accessibilityRole="tablist"` — an incomplete accessibility structure for screen readers. [apps/mobile/src/components/capture/CaptureSheet.tsx]
- [x] [Review][Patch] Race condition, verified reachable by tracing the actual `await` resolution order: if a save is still in flight when the sheet is closed and reopened for a *different* note, the original save's `.then` continuation still fires `handleClose()` on the now-current (unrelated) session — wiping whatever new content the user has since typed. Fix: only clear content and auto-close on save success if the submitted content still matches the current `content` state (i.e. nothing has changed since submission started); otherwise leave the newly-typed draft alone. [apps/mobile/src/components/capture/CaptureSheet.tsx]
- [x] [Review][Patch] The FAB is anchored `right: 24` (bottom-right) — DESIGN.md specifies **bottom-center** in three separate places (the `quick-capture-fab` token's own note, the Components narrative section, and Layout & Spacing/Mobile). Fix: center horizontally instead. [apps/mobile/src/components/capture/QuickCaptureFab.tsx]
- [x] [Review][Patch] `CaptureSheet`'s sheet `View` has no shadow — DESIGN.md's Elevation & Depth section classes "bottom sheets" at the same Floating tier as the FAB (`shadow: 0 8px 24px rgba(0,0,0,0.14)`), which the FAB itself already correctly implements but the sheet doesn't. [apps/mobile/src/components/capture/CaptureSheet.tsx]

**Task 3 correction (documentation, not code):** its description of an "implicit Annuler via FAB-retap" was inaccurate — Task 5 hides the FAB while the sheet is open (AC5), so it can never be retapped to close the sheet. Corrected inline above; backdrop-tap is the only implicit-cancel path, and it already fully satisfies AC4.

**Findings écartés au triage (7)** : perte du brouillon sans confirmation au tap sur le backdrop / bouton retour Android — c'est exactement le comportement demandé à la lettre par l'AC4 ("dismiss sans sauvegarder"), pas un défaut ; toggle "Rêve" non câblé au paramètre de type de l'API `create()` — cohérent avec la décision de scope déjà documentée en Task 1 (mode Rêve = placeholder structurel sans fonctionnalité réelle) ; absence de compteur de caractères à l'approche de la limite de 10 000 — même lacune déjà présente et acceptée sur le `NoteForm.vue` web (story 2.3), pas une régression de cette story ; absence de tests automatisés — cohérent avec l'absence disclosée de framework de test sur mobile dans toutes les stories précédentes ; chaînes françaises codées en dur sans i18n — convention déjà établie dans tout le codebase depuis la story 1.4 ; premier tap sur le backdrop potentiellement consommé par la fermeture du clavier sur Android — comportement OS spéculatif, non vérifiable sans device dans ce sandbox, pas de correctif de code tenté pour un scénario non confirmé.

## Dev Notes

### Three scope boundaries drawn against not-yet-built epics — read Task 1 first

This story sits at the intersection of three other epics' unbuilt infrastructure (offline sync/WatermelonDB — Epic 10; voice capture — Epic 3; Dream Journal — Epic 4). Task 1 documents each boundary explicitly so a future dev agent doesn't accidentally start building Epic 10's offline queue as a "quick addition" to satisfy AC3's literal wording.

### FAB placement rationale — mirrors Story 2.3's web Quick Capture placement judgment call

Story 2.3 (web) had an analogous "no design-token backing for where exactly this goes" problem and resolved it by placing the button in the one persistently-rendered layout element (`AppSidebar.vue`). This story's equivalent decision — render `QuickCaptureFab`/`CaptureSheet` once in `app/(tabs)/_layout.tsx` rather than duplicating per-screen — follows the same reasoning: one shared layout, rendered on every tab, avoids both duplication and any chance of the FAB disappearing on a tab that forgot to include it.

### Gesture-library decision is now blocking two stories' worth of AC gaps, not one

Story 2.4 deferred true swipe-left-to-delete; this story defers true swipe-down-to-dismiss. Both are the same underlying missing-dependency decision (`react-native-gesture-handler` + `react-native-reanimated`, likely needed together). Recommend this decision gets made deliberately once, rather than continuing to accumulate "temporary substitute" gestures story by story — by Epic 5 (Habit rows) or Epic 6 (meal entries), the same tradeoff will likely resurface again.

### API layer — reuse, don't reinvent

`POST /api/v1/notes` already exists and is fully implemented (Story 2.1); Story 2.3 already added the equivalent `create()` to the *web* `notes.api.ts` following the exact same `unwrap<T>` pattern this story's mobile `notes.api.ts` (Story 2.4) already established. No backend changes required.

### Testing Requirements

No automated mobile test framework exists yet (same gap disclosed in Story 2.4). `typecheck` is the only automated gate available; manual verification is blocked entirely in this sandbox (no device/simulator), and this story is more device-behavior-sensitive than Story 2.4 was (see Task 6).

### Project Structure Notes

New files, all under `apps/mobile/`:
```
src/components/capture/CaptureSheet.tsx
src/components/capture/QuickCaptureFab.tsx
```
Modified:
```
src/api/notes.api.ts        # + create
src/hooks/useNotes.ts       # + useCreateNote
app/(tabs)/_layout.tsx      # + QuickCaptureFab + CaptureSheet, rendered once across all tabs
```
Matches architecture.md's canonical `apps/mobile/src/` tree (`components/capture/{CaptureSheet,VoiceRecorder}.tsx` listed there by name — `VoiceRecorder.tsx` is Epic 3 scope, not built here, per Task 1).

### References

- [Source: epics.md#Story 2.5] — user story statement and all 6 acceptance criteria (verbatim)
- [Source: DESIGN.md#Components — quick-capture-fab] — 56px, `rounded.full`, accent background, shadow spec
- [Source: DESIGN.md#Shapes] — `rounded.lg` (16px) for modal sheets
- [Source: EXPERIENCE.md#Component Patterns — Capture Sheet] — two-mode (Note/Dream) toggle, auto-focus, voice button (Epic 3 scope, omitted here), swipe-down/tap-outside dismiss
- [Source: EXPERIENCE.md#Interaction Primitives, Mobile] — "Quick Capture FAB ... Disappears only during full-screen text editing"
- [Source: architecture.md#Project Structure & Boundaries] — canonical `apps/mobile/src/components/capture/` tree
- [Source: architecture.md#Communication Patterns] — TanStack Query key convention, reused identically from Stories 2.3/2.4
- [Source: apps/mobile/src/api/notes.api.ts, src/hooks/useNotes.ts] — established mobile `unwrap<T>` contract and hook shape (Story 2.4) this story extends with `create`/`useCreateNote`
- [Source: apps/mobile/app/(tabs)/capture.tsx] — Story 2.4's segmented-control visual pattern this story's Note/Dream toggle reuses
- [Source: _bmad-output/implementation-artifacts/2-3-web-quick-capture-button-note-form-note-detail-edit-and-delete.md] — web equivalent (`NoteForm.vue`, `useCreateNote`) this story mirrors in spirit
- [Source: _bmad-output/implementation-artifacts/2-4-mobile-notes-list-in-capture-hub-online-mode.md#Dev Notes] — the gesture-library scoping decision this story's swipe-down gap extends

## Dev Agent Record

### Agent Model Used

claude-sonnet-5

### Debug Log References

None beyond what code review surfaced (see Review Findings) — no build/typecheck obstacles encountered.

### Completion Notes List

All 6 tasks complete, all 6 ACs implemented (AC3's offline clause and AC4's true swipe gesture excluded per Task 1's documented, pre-agreed scope boundaries).

- **What was verified:** `tsc --noEmit` clean across `apps/mobile`; `eslint` zero errors on all new/touched files.
- **What was not verified:** identical, larger-than-web gap as Story 2.4 — no mobile simulator/device available in this sandbox. This story is unusually device-behavior-sensitive: the FAB's centered position against a real tab bar, the sheet's 90%-height slide animation and safe-area padding on a notched device, iOS vs Android keyboard-avoidance behavior, and the 300ms auto-focus timing are all things `tsc` cannot verify. **Strongly recommend Mel test this on a device before either story 2.4 or 2.5 is marked done** — both left at `in-progress` for the same reason.
- **Code review (Blind Hunter + Edge Case Hunter + Acceptance Auditor) found 10 real, fixed issues** (7 dismissed as noise, cross-validated against precedents already accepted in Stories 2.2–2.4). Most significant: (a) the FAB was positioned bottom-right instead of DESIGN.md's explicitly-specified bottom-center (cited 3 separate times in the design doc — caught only because the Acceptance Auditor cross-referenced it against the actual token spec); (b) a genuine race condition where an in-flight save resolving after the sheet was closed and reopened for a different note could silently wipe the new draft — traced through the actual `await` resolution order by the Edge Case Hunter, not something either other layer could have found; (c) a documentation error in this story file itself (Task 3 described an "implicit Annuler via FAB-retap" that Task 5's own FAB-hiding logic makes impossible) — corrected inline.
- **Design decisions made without a spec answer, flagged in Tasks/Dev Notes for Mel's review:** (1) AC3's offline path (WatermelonDB) is Epic 10 scope, not built; (2) no voice button (Epic 3 scope); (3) Dream mode is a structural placeholder (Epic 4 scope); (4) no true swipe-down gesture (same gesture-library deferral as Story 2.4's swipe-left-to-delete — recommend making that dependency decision once, covering both gaps).
- **First-of-its-kind addition:** `SafeAreaProvider` wired at the app root (`app/_layout.tsx`) — `react-native-safe-area-context` was an unused dependency until this story's code-review fixes needed `useSafeAreaInsets()`.

### File List

**New:**
- `apps/mobile/src/components/capture/QuickCaptureFab.tsx`
- `apps/mobile/src/components/capture/CaptureSheet.tsx`

**Modified:**
- `apps/mobile/src/api/notes.api.ts` (+ `create`)
- `apps/mobile/src/hooks/useNotes.ts` (+ `useCreateNote`)
- `apps/mobile/src/api/client.ts` (+ request timeout)
- `apps/mobile/app/(tabs)/_layout.tsx` (+ `QuickCaptureFab` + `CaptureSheet`, rendered once across all tabs)
- `apps/mobile/app/_layout.tsx` (+ `SafeAreaProvider`)

### Change Log

- 2026-07-18: Story 2.5 implemented — `QuickCaptureFab` (56px, accent, DESIGN.md shadow token) and `CaptureSheet` (RN `Modal`-based bottom sheet, Note/Dream mode toggle, 90%-height slide) rendered once in `(tabs)/_layout.tsx` so they're visible on every tab and hidden while the sheet itself is open (AC5); `create`/`useCreateNote` extending Story 2.4's mobile API/hook layer. Code review found and fixed 10 issues: FAB re-centered per DESIGN.md (was bottom-right), sheet given its required Floating-tier shadow, a save/reopen race condition that could wipe an unrelated draft, silent save failures, untrimmed content sent to the API, missing Android keyboard-avoidance, missing safe-area insets (new `SafeAreaProvider` at the app root), a mode toggle usable mid-save, an incomplete accessibility tablist structure, and a documentation error in this story's own Task 3. Verified via clean `tsc`/`eslint` only — no device/simulator available in this sandbox. Status → in-progress (not done), pending Mel's manual device verification, same as Story 2.4.
- 2026-07-18 (later same day): Mel tested on-device — note creation confirmed working. Requested one change: the FAB/`CaptureSheet` should be scoped to the Capture tab only, not global across all tabs as originally built per EXPERIENCE.md's literal "always visible on mobile" wording. Moved both from `(tabs)/_layout.tsx` into `(tabs)/capture.tsx`; the previously-inert empty-state "Nouvelle note" CTA (Story 2.4) is now wired to open the sheet. **AC1/AC5 now read as "any screen within the Capture tab" rather than "any mobile tab"** — a deliberate product decision overriding the epics.md wording, not a bug. Confirmed clean `tsc`/`eslint` after the change.
