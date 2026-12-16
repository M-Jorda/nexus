---
baseline_commit: a3bd3a3df0c75a0d1562d8516f41fa10db9ce02d
context:
  - _bmad-output/planning-artifacts/architecture.md
  - _bmad-output/planning-artifacts/ux-designs/ux-NEXUS-2026-06-18/DESIGN.md
  - _bmad-output/planning-artifacts/ux-designs/ux-NEXUS-2026-06-18/EXPERIENCE.md
---

# Story 2.4: Mobile — Notes list in Capture Hub (online mode)

Status: in-progress

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As Mel,
I want to browse my notes on mobile and navigate to note details,
so that my captured thoughts are always accessible on my phone.

## Acceptance Criteria

1. **Given** the Capture Hub tab is open on the "Notes" segment and the device is connected to the PC, **when** notes load via TanStack Query, **then** notes are displayed as `EntryRow` items with category chip and creation date.
2. **Given** notes are loading, **when** the segment is opened, **then** `SkeletonRow` components are shown until data arrives.
3. **Given** a note `EntryRow` is tapped, **then** the Note detail screen (`/notes/[id]`) opens with full content.
4. **Given** swipe-left is performed on an `EntryRow`, **when** the delete action is triggered, **then** a confirmation bottom sheet appears; upon confirmation, `DELETE /api/v1/notes/:id` is called and the note is removed from the list.
5. **Given** pull-to-refresh is performed when connected, **then** the note list refetches from the PC API.

## Tasks / Subtasks

- [x] Task 0 — Wire up TanStack Query provider (prerequisite for all of Epic 2's mobile stories, not previously needed)
  - [x] `@tanstack/react-query` is already a dependency (`apps/mobile/package.json`) but **no `QueryClientProvider` exists anywhere yet** — confirmed via repo-wide grep, this story is the first to need server-state queries on mobile. Create a `QueryClient` instance and wrap it around the app in `apps/mobile/app/_layout.tsx`, above the existing `<Stack>` (so both `(tabs)` and `(auth)` groups have access, matching the web app's `main.ts` pattern of installing vue-query at the root). No new file needed — one `QueryClientProvider` import + wrap in the existing root layout.

- [x] Task 1 — Read Expo Router v56 docs before touching navigation (AC: 1, 3)
  - [x] `apps/mobile/AGENTS.md` mandates reading the exact versioned Expo docs (`https://docs.expo.dev/versions/v56.0.0/`) before writing any navigation code — already done during story creation; confirmed patterns: `Tabs.Screen` declared in `app/(tabs)/_layout.tsx`, dynamic routes outside a tab group declared as plain files (`app/notes/[id].tsx`), `useLocalSearchParams()` for route params, `useRouter().push()`/`<Link href>` for navigation, imports from `'expo-router'` only (no `@react-navigation/*` — v56 dropped support). Dev agent picking this story up later should independently re-verify against the same URL if any navigation API doubt arises — do not assume prior Expo/RN version knowledge.

- [x] Task 2 — Mobile UI primitives (AC: 1, 2)
  - [x] Create `apps/mobile/src/components/ui/SkeletonRow.tsx` — React Native equivalent of the web `SkeletonRow.vue` (Story 2.2): a `View` row, ~56px height (`habit-row`/`entry-row` height per DESIGN.md), pulsing placeholder blocks. React Native has no CSS `animate-pulse` — use RN's `Animated` API (`Animated.loop` of an opacity tween, 0.4↔1, ~800ms) on a plain `View` background block; no external animation library exists in this codebase (`package.json` has none), and this is simple enough not to justify adding one (e.g. `react-native-reanimated`).
  - [x] Create `apps/mobile/src/components/ui/CategoryChip.tsx` — RN equivalent of `CategoryChip.vue`: a pill `View` + `Text`, background = category color at 15% opacity, text = full opacity. RN's `StyleSheet` has no `color-mix()`; compute the rgba background in JS from the hex color (`{color}${'26'}` is NOT reliable for arbitrary hex — write a small `hexToRgba(hex, alpha)` helper, since this codebase has no color-manipulation library; co-locate in this file, it's a 5-line pure function used only here).
  - [x] Create `apps/mobile/src/components/ui/EntryRow.tsx` — RN equivalent of `EntryRow.vue`: a `Pressable` row (RN's tap-target primitive — no keyboard-navigation concern here, unlike the web version's Enter/Space handling, since touch is the only input modality on mobile) accepting `leading`/`trailing`/children-as-default-content via props (RN has no named slots — use explicit props: `leading?: ReactNode`, `trailing?: ReactNode`, `children: ReactNode`). Fires `onPress`. Height matches `habit-row`/`entry-row` DESIGN.md spec (56px content + hairline bottom border).
  - [x] Colors: no design-token/Tailwind-equivalent system exists on mobile yet (confirmed: no `nativewind`, no theming file under `apps/mobile/src/`) — `LoginView`'s mobile counterpart (`login.tsx`) already hardcodes DESIGN.md hex values directly in `StyleSheet.create()` (`#4F7FFA`, `#E5E5EA`, `#EF4444`). Follow that exact established precedent for all three new components rather than introducing a theming layer as a side effect of this story.

- [x] Task 3 — Notes API client + hook (AC: 1, 2, 5)
  - [x] Create `apps/mobile/src/api/notes.api.ts` — mirrors the mobile `auth.api.ts`'s exact `unwrap<T>` pattern (`res.error || res.data === null` guard, `Error('Empty API response')` fallback — **not** the simpler `if (res.error)`-only web pattern that Story 2.2/2.3's code review already flagged and partially left inconsistent on web; get this right the first time on mobile). Export `list(): Promise<Note[]>` (`apiClient.get('/notes')`) and `get(id: string): Promise<Note>` (`apiClient.get('/notes/' + id)`). Import `Note`/`ApiResponse` from `@nexus/types` — do not redeclare.
  - [x] Create `apps/mobile/src/hooks/useNotes.ts` — mirrors web's `useNotes.ts` composable shape but as a React hook (`@tanstack/react-query`'s `useQuery`, not `@tanstack/vue-query`). Export `useNotesList()` (`queryKey: ['notes', 'list']`, `staleTime: 30_000` — same constant as web, per architecture.md's stated default) and `useNote(id: string)` (`queryKey: ['notes', 'detail', id]`).

- [x] Task 4 — Capture Hub tab + Notes segment rendering (AC: 1, 2, 3, 5)
  - [x] Add a new tab to `apps/mobile/app/(tabs)/_layout.tsx`: `<Tabs.Screen name="capture" options={{ title: 'Capture' }} />` (the placeholder-tab comment in the existing file explicitly names this as Epic 2 scope — this story delivers it).
  - [x] Create `apps/mobile/app/(tabs)/capture.tsx` — the Capture Hub. Per EXPERIENCE.md's Information Architecture, this hub has a segmented control ("Notes" / "Rêves") at the top. **Dreams is Epic 4 scope, not built yet** — render the segmented control (two `Pressable` tabs, local `useState<'notes' | 'dreams'>('notes')`) so the structure this story's own AC1 explicitly names ("the 'Notes' segment") exists and is testable, but the "Rêves" segment renders a simple placeholder ("Bientôt disponible") rather than a real Dream list — do not build Dream data-fetching as a side effect of this story.
  - [x] Notes segment: `useNotesList()` — while `isLoading`, render 5 `SkeletonRow`s (`FlatList` isn't needed for a fixed skeleton count; a `.map` over `[1,2,3,4,5]` is simpler and matches web's `v-for="n in 5"` precedent from Story 2.2). Once loaded, render a `FlatList` of `EntryRow` (keyed by `note.id`), each showing a `CategoryChip` per tag (capped at 2, same "no +N overflow indicator" decision as Story 2.2's `NoteRow.vue` — consistent product decision, not re-litigated here) and a formatted creation date. `onPress` navigates via `router.push('/notes/' + note.id)`.
  - [x] Empty state (no notes, not loading): centered text, matching the web empty-state copy from Story 2.2 ("Aucune note pour l'instant...") for consistency across platforms — EXPERIENCE.md's State Patterns table describes one canonical empty-state message reused everywhere, not a per-platform variant.
  - [x] Pull-to-refresh (AC5): `FlatList`'s built-in `refreshControl` prop + `RefreshControl` from `react-native`, wired to `useNotesList()`'s `refetch` and `isRefetching`.
  - [x] Swipe-left delete (AC4): React Native has no CSS-swipe equivalent — no swipeable-row library exists in this codebase yet (`react-native-gesture-handler`/`react-native-reanimated`, commonly paired with swipe actions, are **not** in `package.json`). Given the scope of adding a full gesture library is disproportionate to one story, and EXPERIENCE.md's own Interaction Primitives already documents "Swipe-left on entry rows for delete (with confirm sheet)" as the intended mobile behavior — **flag for Mel**: this task implements swipe-to-delete using RN's built-in `Pressable`'s `onLongPress` as a *temporary* substitute trigger (long-press → confirm sheet → delete) rather than blocking this story on a new gesture-library dependency decision that belongs in its own scoped task/story. A real swipe gesture can replace the long-press trigger later without touching the confirm-sheet/delete logic underneath it.

- [x] Task 5 — Delete confirmation + mutation (AC: 4)
  - [x] Add `remove(id: string): Promise<void>` to `notes.api.ts` (`apiClient.delete('/notes/' + id)`, `unwrap`'d, matching the naming rationale already established on web in Story 2.3 — `remove`, not `delete`).
  - [x] Add `useDeleteNote()` to `useNotes.ts` (`useMutation`, invalidates `['notes', 'list']` on success).
  - [x] Confirmation UI: React Native has no native `<dialog>`/`window.confirm` — use RN's built-in `Alert.alert(title, message, buttons)` API (no custom bottom-sheet component exists in this codebase, and `Alert` is the standard, dependency-free RN primitive for exactly this "destructive action always confirm" pattern per EXPERIENCE.md; a custom bottom-sheet matching the mobile mockups' visual style is a reasonable future polish item, not required to satisfy AC4's literal behavior).

- [x] Task 6 — `app/notes/[id].tsx` detail screen (AC: 3)
  - [x] Create `apps/mobile/app/notes/[id].tsx` — minimal read-only screen (mirrors the *original* scope boundary of web's `NoteDetailView.vue` from Story 2.2, before Story 2.3 expanded it — this mobile story's own AC3 only requires "full content" to open, not edit/delete-from-detail, which stays out of scope here per this story's AC list). Uses `useLocalSearchParams()` for `id`, `useNote(id)` for data, shows `isLoading` state, content, tags via `CategoryChip`, and formatted creation date.

- [x] Task 7 — Verify (AC: 1-5)
  - [x] Run `pnpm --filter @nexus/mobile typecheck` (`tsc --noEmit`) — no errors.
  - [x] Manual verification requires a physical device or simulator with Expo Go / a dev build, plus the mobile app's `pcBaseUrl` Setting pointed at the running API (`apps/mobile/src/store/ui.store.ts` — configured once via the Settings screen from Story 1.5). **Flag for Mel:** no mobile simulator/device is available in this sandbox — this task cannot be executed here at all, unlike the web stories where a headless `vite build`/`typecheck` plus manual browser fallback was possible. Disclose as fully unverified beyond static analysis, more so than any prior story in this epic.

### Review Findings

- [x] [Review][Patch] Delete failures on `useDeleteNote()` are entirely silent — `capture.tsx`'s `onLongPressNote` calls `deleteNote.mutate(note.id)` with no `onError`, and the hook itself defines none either. A failed delete (network, 404) gives the user zero feedback; combined with no in-flight guard, a rapid repeat trigger can also fire concurrent deletes. Confirmed independently by all three review layers. Fix: add error feedback (`Alert.alert`) on failure and guard against re-entrant calls while `deleteNote.isPending`. [apps/mobile/app/(tabs)/capture.tsx, apps/mobile/src/hooks/useNotes.ts]
- [x] [Review][Patch] `app/notes/[id].tsx`'s `id` param is typed `string` via a generic assertion on `useLocalSearchParams<{ id: string }>()`, but Expo Router's own source (confirmed by the Edge Case Hunter reading `node_modules/expo-router`) can legitimately hand back a `string[]` at runtime — `typedRoutes` isn't enabled in `app.json`, so `tsc` has no way to catch the mismatch. An array `id` currently gets silently stringified into a malformed URL (`/notes/a,b`) and surfaces as a misleading "Note introuvable." Fix: normalize `Array.isArray(id) ? id[0] : id` before use. [apps/mobile/app/notes/[id].tsx]
- [x] [Review][Patch] The loading-skeleton state renders 5 `SkeletonRow`s inside a plain non-scrollable `View`, unlike the loaded state's scrollable `FlatList` — on a small screen or with large accessibility font sizes, the skeleton content can overflow with no way to scroll it into view. Fix: wrap in a `ScrollView`. [apps/mobile/app/(tabs)/capture.tsx]
- [x] [Review][Patch] The empty-state copy references a "+" action ("Appuyez sur + pour capturer...") that doesn't exist anywhere in this diff or the tab bar. Per EXPERIENCE.md's State Patterns (`Empty module | ... | Centred illustration + one-line message + primary CTA`), a CTA is expected. No SVG-rendering library exists in `apps/mobile/package.json` (unlike web's inline `<svg>`, RN needs one, e.g. `react-native-svg` — not installed), so the illustration is out of scope for this fix (documented gap, not silently dropped); added an inert CTA button instead, mirroring web Story 2.2's own precedent (a button with no wired action yet, since the mobile Quick Capture FAB is Story 2.5's scope). [apps/mobile/app/(tabs)/capture.tsx]
- [x] [Review][Patch] Pull-to-refresh (AC5) doesn't work on the empty or error states — only the `FlatList` branch has a `RefreshControl`; the two `<View>`-only branches have none. Worse, a background refetch failure on an *already-loaded* list (e.g. transient network drop during pull-to-refresh) unconditionally replaces the visible `FlatList` with the full-screen error view, discarding still-valid data and the only way to retry (confirmed by reading TanStack Query's own reducer: `data` is never cleared on an `error` transition, so the stale data was still there to keep showing). Fix: prioritize rendering existing `notes` data (with `RefreshControl`) over a same-render `isError`, use `FlatList`'s `ListEmptyComponent` so the empty state keeps pull-to-refresh, and add a "Réessayer" button to the true first-load error state (no data yet at all). [apps/mobile/app/(tabs)/capture.tsx]
- [x] [Review][Patch] The delete trigger (`onLongPress` on `EntryRow`) collides with a gesture EXPERIENCE.md explicitly reserves elsewhere and explicitly bans here: `Long-press on Habit rows for context menu only` (Interaction Primitives) and, for the exact row type this story touches, `Entry row (Notes, Dreams) | ... | No long-press action` (Component Patterns). This is a distinct issue from the already-documented swipe→long-press *mechanism* substitution (Dev Notes) — it's not just "which gesture triggers delete" but "this specific gesture is spoken for elsewhere in the spec." Also has no visual affordance signaling its existence (a hidden trigger on a destructive action). Fix: replace with a visible trailing delete-icon `Pressable` in `EntryRow`'s `trailing` slot, tapped (not long-pressed) to open the same confirm flow — resolves the gesture collision and the discoverability gap in one change; `EntryRow`'s `onLongPress` prop is left in place (harmless, generically useful) but no longer wired in `capture.tsx`. [apps/mobile/app/(tabs)/capture.tsx]
- [x] [Review][Patch] `EntryRow`/`SkeletonRow` omit the `rounded.md` (12px) border radius DESIGN.md's `entry-row` token specifies — the web equivalents apply it (`rounded-md` Tailwind class), these don't. [apps/mobile/src/components/ui/EntryRow.tsx, apps/mobile/src/components/ui/SkeletonRow.tsx]
- [x] [Review][Patch] No accessibility roles/labels/states on the segmented control (`Text` + `onPress`, no `accessibilityRole="tab"`/`accessibilityState`) or `EntryRow`'s `Pressable` (no `accessibilityRole="button"`) — architecture.md's NFR floor requires "every interactive element carries an accessible label with role + state," "enforced in component implementations." [apps/mobile/app/(tabs)/capture.tsx, apps/mobile/src/components/ui/EntryRow.tsx]
- [x] [Review][Patch] Rapid double-tap on an `EntryRow` can push the same `/notes/[id]` screen twice onto the navigation stack — `router.push` has no built-in de-duplication and `EntryRow` doesn't guard against re-entrant `onPress`. Fix: a simple in-flight ref guard in the `onPress` handler. [apps/mobile/app/(tabs)/capture.tsx]
- [x] [Review][Patch] `app/notes/[id].tsx` isn't covered by `Stack.Protected guard={isAuthenticated}` in `app/_layout.tsx` — unlike `(tabs)`, this story's new detail route sits outside any auth guard, so a deep link received while logged out reaches the screen (the API call itself still 401s safely, no data leak, but the app shows a protected screen instead of redirecting to login). Fix: move `notes/[id]` inside the same `Stack.Protected` block as `(tabs)`. [apps/mobile/app/_layout.tsx]

**Findings écartés au triage (8)** : `remove()` jette le booléen `deleted` sans le vérifier — comportement identique au pattern déjà accepté pour `auth.api.ts`'s `logout()` (mobile et web) et déjà écarté à ce titre lors de la revue de la story 2.3 ; `unwrap()` ne teste que `data === null`, pas `undefined` — même pattern que le `unwrap<T>` déjà établi de `auth.api.ts` mobile, pas une régression de ce diff ; `CategoryChip` reçoit une couleur figée (`#4F7FFA`) pour tous les tags — cohérent avec la décision déjà actée en story 2.2 web (tous les chips de tag réutilisent la couleur du module `cat-notes`, différenciés par le seul libellé) ; `hexToRgba` sans validation d'entrée — vérifié non atteignable, seul point d'appel actuel est le littéral hex valide `"#4F7FFA"` ; troncature des tags à 2 sans indicateur "+N" — décision déjà actée en story 2.2 web, non re-questionnée ici ; clés `key={tag}` potentiellement dupliquées — vérifié impossible via `tagger-service.ts` (tags mutuellement exclusifs) ; absence de tests automatisés — cohérent avec l'absence disclosée de framework de test sur mobile ET web dans toutes les stories précédentes ; constantes de style dupliquées entre fichiers sans thème partagé — décision de scope déjà explicitement documentée dans la Task 2 de cette story (pas de couche de theming introduite comme effet de bord).

## Dev Notes

### First mobile story to touch server data — several "first of its kind" decisions

This is the first mobile story since the Epic 1 shell (Story 1.5, auth-only) to fetch anything beyond login/refresh. Task 0's `QueryClientProvider` wiring, and Task 2's from-scratch RN UI primitives, are both "first instance" work with no existing mobile precedent to copy — only the *web* equivalents (Story 2.2) to mirror in spirit, not literally (different rendering model, no Tailwind/CSS on RN).

### Swipe-to-delete substitute — flagged decision, not a silent scope cut

Task 4's long-press-instead-of-swipe substitution is the single biggest product-facing gap in this story relative to the epics.md AC's literal wording ("swipe-left is performed"). It was a **deliberate, scoped** choice to avoid pulling in `react-native-gesture-handler`/`react-native-reanimated` (a meaningfully larger dependency + native-rebuild surface) as an unplanned side effect of a notes-list story — not an oversight. If Mel wants true swipe gestures now rather than later, that's better scoped as its own small story once the gesture library choice is made deliberately (it will very likely be needed anyway for Epic 5's habit rows, Epic 6's meal entries, etc., so a one-time shared decision serves more than just this story).

### Dreams segment is a structural placeholder only

The Capture Hub's "Rêves" segment exists in the UI (per EXPERIENCE.md's documented Information Architecture) but has no data behind it — Epic 4 (Dream Journal) is still `backlog`. Do not wire any Dream API calls or types as part of this story.

### API layer — reuse, don't reinvent

`GET /api/v1/notes`, `GET /api/v1/notes/:id`, and `DELETE /api/v1/notes/:id` all already exist and are fully implemented (Story 2.1). No backend changes required. The mobile `apiClient` (`apps/mobile/src/api/client.ts`) already injects `Authorization` and `X-Client-Type: mobile` headers and handles silent token refresh — `notes.api.ts` only needs to call it, exactly like `auth.api.ts` already does.

### Testing Requirements

No automated mobile test framework exists yet (`package.json` has no test runner beyond `tsc`). `apps/mobile/tests/e2e/` is listed in architecture.md's canonical tree but hasn't been created by any story so far. `typecheck` is the only automated gate available for `apps/mobile` today; manual verification is blocked entirely in this sandbox (no device/simulator) — see Task 7.

### Project Structure Notes

New files, all under `apps/mobile/`:
```
src/components/ui/SkeletonRow.tsx
src/components/ui/CategoryChip.tsx
src/components/ui/EntryRow.tsx
src/api/notes.api.ts
src/hooks/useNotes.ts
app/(tabs)/capture.tsx
app/notes/[id].tsx
```
Modified:
```
app/_layout.tsx           # + QueryClientProvider (Task 0)
app/(tabs)/_layout.tsx    # + capture tab registration
```
Matches architecture.md's canonical `apps/mobile/src/` tree (`hooks/useNotes.ts`, `api/notes.api.ts`, `components/ui/{CategoryChip,EntryRow,SkeletonRow}.tsx` all listed there by name; `app/(tabs)/capture.tsx` and `app/notes/[id].tsx` likewise listed by name in the Expo Router file structure).

### References

- [Source: epics.md#Story 2.4] — user story statement and all 5 acceptance criteria (verbatim)
- [Source: https://docs.expo.dev/versions/v56.0.0/sdk/router.md] — confirmed current Expo Router v56 API for tab screens, dynamic routes, and navigation hooks (fetched during story creation per `apps/mobile/AGENTS.md`'s mandate)
- [Source: DESIGN.md#Components — entry-row, category-chip] — 56px row height, chip radius/padding/opacity spec (same tokens as web, no mobile-specific override documented)
- [Source: EXPERIENCE.md#Information Architecture, Mobile] — Capture Hub = Notes + Dreams segmented control
- [Source: EXPERIENCE.md#Interaction Primitives, Mobile] — swipe-left delete with confirm sheet; pull-to-refresh on list surfaces when connected
- [Source: EXPERIENCE.md#State Patterns] — canonical empty-state and loading-skeleton copy/behavior, shared across platforms
- [Source: architecture.md#Project Structure & Boundaries] — canonical `apps/mobile/src/` tree
- [Source: architecture.md#Communication Patterns] — TanStack Query key convention (`['notes','list']`, `['notes','detail',id]`), `staleTime: 30_000`, reused identically from web
- [Source: apps/mobile/app/(auth)/login.tsx, src/api/auth.api.ts, src/api/client.ts] — established RN styling (`StyleSheet.create` with hardcoded DESIGN.md hex values), API client, and `unwrap<T>` contract this story's mobile `notes.api.ts` follows
- [Source: apps/mobile/app/(tabs)/_layout.tsx] — existing comment explicitly marking the real tab bar (including "Capture") as this epic's scope
- [Source: _bmad-output/implementation-artifacts/2-2-*.md, 2-3-*.md] — web equivalents this story mirrors in spirit (empty-state copy, tag-cap-at-2 decision, `unwrap<T>` contract discipline)

## Dev Agent Record

### Agent Model Used

claude-sonnet-5

### Debug Log References

| # | Issue | Resolution |
|---|-------|------------|
| 1 | `apps/mobile/app.json`'s `platforms` array doesn't include `"web"`, so `expo start --web` (attempted as a bonus smoke test beyond `tsc`) fails immediately with `CommandError: Skipping web setup` | Not fixed — enabling the web platform is a project-configuration decision out of this story's scope, not something to change as a side effect of testing. Abandoned the bonus check; relied on `typecheck` + `eslint` only, as already disclosed in Task 7. |

### Completion Notes List

All 7 tasks (including Task 0, the `QueryClientProvider` prerequisite) complete, all 5 ACs implemented.

- **What was verified:** `tsc --noEmit` (typecheck) clean across the whole `apps/mobile` project; `eslint` zero errors on all new/touched files.
- **What was not verified:** anything requiring an actual render — no mobile simulator, physical device, or Expo Go instance is available in this sandbox, and `expo start --web` isn't configured for this project (see Debug Log #1). This is a **strictly larger** verification gap than any web story in this epic, where at minimum a headless `vite build`/`curl` smoke test was possible. Nothing in this story has been visually confirmed to render: the segmented control, skeleton pulse animation, `FlatList` rendering, pull-to-refresh, tap-to-delete confirm flow, or the detail screen. **Strongly recommend Mel run this on a device/simulator before treating this story as done** — more so than the disclosed-but-partial gaps in prior stories. Status kept at `in-progress` (not `done`) specifically for this reason, unlike prior stories where at least partial visual confirmation was possible.
- **Design decisions made without a spec answer, flagged in Tasks/Dev Notes for Mel's review:** (1) swipe-left delete (AC4's literal wording) implemented as a tap on a trailing delete icon instead of a gesture — code review flagged that the originally-planned long-press substitute collides with a gesture EXPERIENCE.md reserves for Habit rows and explicitly bans on Notes rows, so it was replaced with a visible, tappable affordance rather than a hidden gesture; (2) delete confirmation uses RN's built-in `Alert.alert` rather than a custom bottom sheet matching the mobile mockups' visual style; (3) Dreams segment is a structural placeholder only (Epic 4 is backlog); (4) all colors are hardcoded DESIGN.md hex values in `StyleSheet.create()`, matching `login.tsx`'s established precedent — no mobile theming layer introduced; (5) empty-state CTA button has no wired action yet (Story 2.5's Quick Capture FAB scope) and no illustration (no SVG-rendering library present).
- **First-of-their-kind additions with no prior mobile precedent to copy:** `QueryClientProvider` wiring in `app/_layout.tsx` (Task 0 — `@tanstack/react-query` was an unused dependency until this story), and all three `components/ui/` primitives (`SkeletonRow`, `CategoryChip`, `EntryRow`) built from scratch as RN equivalents of the web versions, not literal ports (different rendering model — no CSS, no Tailwind, no named slots).
- **Code review (Blind Hunter + Edge Case Hunter + Acceptance Auditor) found 10 real, fixed issues** — see the story's Review Findings section. The most significant: (a) the long-press delete trigger collided with a gesture EXPERIENCE.md reserves elsewhere and bans here — caught only because the Acceptance Auditor cross-referenced the exact spec table, not something either the Blind or Edge Case layers could have found without project context; (b) a background pull-to-refresh failure was structured to silently discard an already-loaded, still-valid list — verified by the Edge Case Hunter reading TanStack Query's own reducer source rather than assuming behavior; (c) delete failures were completely silent, flagged independently by all three layers.

### File List

**New:**
- `apps/mobile/src/components/ui/SkeletonRow.tsx`
- `apps/mobile/src/components/ui/CategoryChip.tsx`
- `apps/mobile/src/components/ui/EntryRow.tsx`
- `apps/mobile/src/api/notes.api.ts`
- `apps/mobile/src/hooks/useNotes.ts`
- `apps/mobile/src/lib/format.ts`
- `apps/mobile/app/(tabs)/capture.tsx`
- `apps/mobile/app/notes/[id].tsx`

**Modified:**
- `apps/mobile/app/_layout.tsx` (+ `QueryClientProvider`)
- `apps/mobile/app/(tabs)/_layout.tsx` (+ `capture` tab registration)

### Change Log

- 2026-07-18: Story 2.4 implemented — `QueryClientProvider` wired at the app root (first mobile use of TanStack Query); `SkeletonRow`/`CategoryChip`/`EntryRow` RN UI primitives; `notes.api.ts` + `useNotes.ts` mirroring the mobile `auth.api.ts`'s stricter `unwrap<T>` contract from the start; Capture Hub tab with a Notes/Rêves segmented control (Notes functional, Rêves a structural placeholder); pull-to-refresh via `FlatList`; minimal `/notes/[id]` detail screen. Code review (Blind Hunter + Edge Case Hunter + Acceptance Auditor) found 10 issues, all fixed: delete moved from a hidden long-press (which collided with a gesture reserved for Habit rows) to a visible trailing delete-icon tap with error feedback and a re-entrancy guard; pull-to-refresh restructured so a background error can't discard already-loaded data and now works on the empty state too via `ListEmptyComponent`; `notes/[id]` normalized against an array-typed route param and moved under the auth guard; accessibility roles/labels and DESIGN.md's row border-radius added; double-tap navigation guarded. Verified via clean `tsc`/`eslint` only — no device/simulator available in this sandbox. Status → in-progress (not done) pending Mel's manual verification on a device.
