---
baseline_commit: bdb67d4cf858957fd9d8460419f931174cfa7159
context:
  - _bmad-output/planning-artifacts/architecture.md
  - _bmad-output/planning-artifacts/ux-designs/ux-NEXUS-2026-06-18/DESIGN.md
  - _bmad-output/planning-artifacts/ux-designs/ux-NEXUS-2026-06-18/EXPERIENCE.md
---

# Story 2.2: Web — Notes list with skeleton loading and empty state

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As Mel,
I want to browse all my notes in a list with proper loading states,
so that I can quickly find and read any captured thought.

## Acceptance Criteria

1. **Given** the Notes sidebar link is clicked and data is loading, **when** TanStack Query is fetching, **then** `SkeletonRow` components (same height as the real `EntryRow`) are displayed — no spinner.
2. **Given** notes exist, **when** the Notes view renders, **then** each note is displayed as an `EntryRow` with: a `CategoryChip` (category color at 15% opacity bg, full-opacity text), content preview, and creation timestamp.
3. **Given** no notes exist, **when** the Notes view renders, **then** a centered empty state is shown with an illustration, the text "No notes yet. Tap + to capture your first thought." (translated to French per this codebase's established UI-copy convention — see Dev Notes), and a primary CTA button.
4. **Given** the Notes list, **when** an `EntryRow` is clicked, **then** the Note detail view opens (route `/notes/:id`).
5. **Given** the sidebar at ≥1100px, **when** Notes is the active route, **then** the Notes sidebar item is highlighted with the accent color underline.

## Tasks / Subtasks

- [x] Task 1 — Reusable UI primitives (AC: 1, 2)
  - [x] Create `apps/web/src/components/ui/SkeletonRow.vue` — 56px height, `rounded-md`, `border-hairline` divider (matches `entry-row` token in DESIGN.md), a pulsing placeholder block (Tailwind `animate-pulse` on a `bg-surface-overlay` bar) standing in for the chip/content/meta regions. No spinner, no text.
  - [x] Create `apps/web/src/components/ui/CategoryChip.vue` — props `label: string`, `color: string` (a CSS color/var, e.g. `var(--color-cat-notes)`). Renders a `rounded-full` pill, `padding: 2px 10px`, `text-label` font, background = `color` at 15% opacity, text = `color` at full opacity (use an inline `style` binding with `color-mix(in srgb, ...)` or a pre-computed rgba — do not hardcode a Tailwind utility class per color since colors are CSS custom properties, not static Tailwind colors).
  - [x] Create `apps/web/src/components/ui/EntryRow.vue` — generic list row, 56px height, `rounded-md`, `border-b border-border-hairline`, hover `bg-surface-overlay` (per EXPERIENCE.md "Hover states on rows and cards"). Named slots: `leading` (chip/dot), default (title/preview + meta line), `trailing` (optional action). Emits `click`. Root element is a focusable `<div role="button" tabindex="0">` (or a native `<button>` if slot content styling allows it) that also emits `click` on `Enter`/`Space` (`@keydown.enter`, `@keydown.space.prevent`) — EXPERIENCE.md's Web (PC) interaction primitives require keyboard navigation (Tab, Enter, arrow keys on lists) on every interactive element; a bare `<div @click>` is not keyboard-reachable. This is the shared primitive `NoteRow.vue` (Task 3) wraps — do not duplicate row-shell markup inside `NoteRow.vue`.

- [x] Task 2 — Notes API client + TanStack Query composable (AC: 1, 2)
  - [x] Create `apps/web/src/api/notes.api.ts` — follow `auth.api.ts`'s exact pattern (same `unwrap<T>` helper shape, do not redefine it — either duplicate the tiny helper locally per that file's existing precedent, or extract to `api/client.ts` if you prefer, but do not diverge from its error-unwrapping behavior). Export `list(): Promise<Note[]>` calling `apiClient.get<ApiResponse<Note[]>>('/notes')`. Import `Note` from `@nexus/types`, `ApiResponse` likewise — do not redeclare either type.
  - [x] Create `apps/web/src/composables/useNotes.ts` — TanStack Vue Query wrapper, per architecture.md's "composables are the only way to access server data from components" rule. Export `useNotesList()` returning `useQuery({ queryKey: ['notes', 'list'], queryFn: notesApi.list, staleTime: 30_000 })` (30s `staleTime` matches architecture.md's stated default — do not invent a different value). Leave room in this same file for Story 2.3 to add `useNote(id)`/mutations later — one file per domain, per the canonical tree.

- [x] Task 3 — `NoteRow.vue` + `NotesView.vue` list rendering (AC: 1, 2, 4)
  - [x] Create `apps/web/src/components/notes/NoteRow.vue` — props `note: Note`. Wraps `EntryRow`: `leading` slot renders one `CategoryChip` per tag in `note.tags`, capped at 2 (DESIGN.md: "list rows show at most two chips" — if `note.tags.length > 2`, render only the first two; do not add a "+N" overflow indicator, that's not specified anywhere). Default slot renders `note.content` truncated to one line via CSS (`line-clamp-1 overflow-hidden`, not JS substring — avoids unicode-unsafe truncation) plus a `meta`-styled formatted timestamp below it. Emits `click` (bubbled from `EntryRow`).
  - [x] Add a `formatEntryTimestamp(iso: string): string` helper (co-locate in `NoteRow.vue` or a small `lib/format.ts` if you anticipate reuse from `NoteDetailView.vue` in Story 2.3 — reuse is likely, so prefer the shared `lib/format.ts` location) using `new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))` — OS-locale formatting client-side, per architecture.md's "Display formatting is always client-side" rule. Do not hardcode a French date format string.
  - [x] Replace the stub content of `apps/web/src/views/NotesView.vue` with: call `useNotesList()`; while `isLoading`, render 5 `SkeletonRow` instances (`v-for="n in 5"` — an arbitrary but reasonable placeholder count, no spec value given); once loaded and `notes.length > 0`, render one `NoteRow` per note (`v-for` keyed by `note.id`) inside a `divide-y divide-border-hairline` container; `@click` on a `NoteRow` calls `router.push(`/notes/${note.id}`)`.

- [x] Task 4 — Empty state (AC: 3)
  - [x] In `NotesView.vue`, when `!isLoading && notes.length === 0`, render a centered block: a simple inline SVG illustration (no asset pipeline/icon library exists in this codebase yet — use a minimal inline `<svg>`, e.g. a stylised document/note outline in `ink-secondary` stroke color; do not add a new icon dependency for one illustration), the French text **"Aucune note pour l'instant. Appuyez sur + pour capturer votre première pensée."** (translated from the AC's illustrative English string — see Dev Notes on why), and a primary CTA `<button>` styled like `LoginView.vue`'s existing submit button (`bg-accent text-accent-foreground rounded-md px-4 py-2`, not a new `AppButton` component — none exists yet and one button doesn't justify introducing the abstraction). The CTA has no wired action yet (Quick Capture doesn't exist until Story 2.3) — render it disabled-looking is wrong (AC just says "a primary CTA button", not that it must be non-functional-looking); instead give it a harmless click handler that does nothing yet, with a one-line comment noting Story 2.3 wires it to Quick Capture.

- [x] Task 5 — Route for Note detail + minimal `NoteDetailView.vue` (AC: 4)
  - [x] Add `{ path: '/notes/:id', name: 'note-detail', component: NoteDetailView }` to `apps/web/src/router/index.ts` (guarded like every other route — no change needed to the existing `beforeEach`, it already guards everything except `login` by name).
  - [x] Create `apps/web/src/views/NoteDetailView.vue` as a **minimal, read-only placeholder**: fetch the note by `route.params.id` (add a `useNote(id)` query to `useNotes.ts` — `useQuery({ queryKey: ['notes', 'detail', id], queryFn: () => notesApi.get(id), staleTime: 30_000 })`; add the corresponding `get(id: string): Promise<Note>` to `notes.api.ts`), show `content`, `createdAt` (formatted), and tag chips. **Do not** build edit/delete UI, last-modified display, or language display here — full detail view (edit, delete, all metadata) is Story 2.3's explicit scope (its AC4 lists these). This view exists only so AC4's "the Note detail view opens" is literally true; Story 2.3 will expand it in place.

- [x] Task 6 — Sidebar active-state and breakpoint correction (AC: 5)
  - [x] **UPDATE** `apps/web/src/components/layout/AppSidebar.vue`. Current state (from Story 1.4): full sidebar shows at Tailwind's `md:` (768px) breakpoint, icon rail below it — a deliberate simplification documented in Story 1.4's Dev Notes, but it only implements 2 of EXPERIENCE.md's 3 responsive tiers (`< 768px` icon rail, `768–1100px` icon rail, `≥1100px` full sidebar — see `[Source: EXPERIENCE.md#Responsive & Platform]`). This story's AC5 is the first to test behavior specifically "at ≥1100px", which is meaningless to verify unless the 1100px tier actually exists — so implement it now: add a custom breakpoint (`tailwind.config.ts` → `theme.extend.screens: { nav: '1100px' }`, or use Tailwind's arbitrary `min-[1100px]:` variant inline — prefer the named `nav` screen for readability, it'll be reused by every other view). Full sidebar renders only at `nav:` (1100px)+; icon rail renders below that (replacing the current `md:` 768px cutoff for the full-sidebar toggle — the icon rail's own visibility logic already correctly spans everything below its threshold, just move the threshold).
  - [x] Change the active-route indicator from the current `border-l-2 border-accent` (left border) to an accent-color **underline**, per DESIGN.md's "the accent... marks the primary action on any given screen — the FAB, the primary button, **the active tab underline** — and nothing else." Use `border-b-2 border-accent` (bottom border) in place of `border-l-2`, applied via the existing `active-class` binding on the full-sidebar `RouterLink` (the icon-rail's own active state — currently a background tint — is unaffected, EXPERIENCE.md doesn't specify an icon-rail-specific active treatment and this story's AC5 only concerns the full sidebar at ≥1100px).
  - [x] Manually verified in a real browser by Mel post-review (2026-07-18, Docker access restored — see Review Findings): connected, navigated to `/notes`, confirmed the empty state (illustration + "Aucune note pour l'instant..." + inert "Nouvelle note" CTA, matching AC3 and the story's own documented CTA decision). **Not separately re-confirmed at this pass:** the ~900px/~1200px sidebar breakpoint and active-underline visual (AC5) — the underlying cascade bug was fixed in code review (`!border-accent`) and verified via actual compiled-CSS inspection by two independent review layers, but not re-eyeballed in-browser at the specific breakpoints; skeleton/list rendering against real notes (AC1/AC2/AC4) — no notes exist yet in this fresh database to exercise those states.

- [x] Task 7 — Verify (AC: 1-5)
  - [x] Run `pnpm --filter @nexus/web typecheck` (`vue-tsc --noEmit`) — no errors.
  - [x] Run `pnpm --filter @nexus/web build` — clean production build.
  - [x] `eslint apps/web/src` — zero new errors in files this story touches (1 pre-existing error in untouched `main.ts` confirmed via `git status` to predate this story; `.vue` files are project-wide ignored by the flat ESLint config — confirmed the same is true of pre-existing `App.vue`/`LoginView.vue`, not something this story introduced or could fix in scope).
  - [x] Manual browser flow **completed for the empty-state path post-review** (2026-07-18): the original sandbox's Docker-access gap was resolved (see Review Findings — required fixing 3 unrelated infra bugs in `docker-compose.dev.yml`/`apps/api/Dockerfile`: `.env` resolution, the API dev container's `tsx` invocation, and Prisma's missing `openssl` runtime dependency). Mel connected via the seeded user and confirmed the empty state (AC3) renders as specified. **Still not exercised:** the ~900px/~1200px sidebar breakpoint transition and active-underline (AC5) in-browser (fixed and verified via compiled-CSS inspection during code review, not re-eyeballed at real widths), and skeleton/list rendering against real notes (AC1/AC2/AC4 — no notes exist yet in this fresh database).
  - [x] **No automated component test framework exists in `apps/web` yet** (`package.json` has no `vitest`/`@vue/test-utils`; architecture.md's bootstrap commands only add `vitest` under the API's dependencies, not the web app's — confirmed by reading both). Story 1.4 established the precedent of manual browser verification only for web UI stories (its one-off Playwright script was explicitly "not added to the project's package.json"). This story follows the same precedent rather than unilaterally introducing new test infrastructure as a side effect of a list-view story. **Flagging for Mel:** if persisted web component tests are wanted going forward, that's a dedicated setup decision (Vitest + `@vue/test-utils` + `jsdom`), better scoped as its own story/task than bundled here.

### Review Findings

- [x] [Review][Patch] `NotesView.vue` n'a pas d'état d'erreur — un échec réseau/API sur `useNotesList()` (isError sans jamais être vérifié) rend `notes` `undefined` après `isLoading` devient `false`, ce qui tombe dans la branche `v-else` de l'état vide (`v-else-if="notes && notes.length > 0"` puis `v-else`). L'utilisateur voit "Aucune note pour l'instant..." + CTA au lieu d'un message d'erreur — confondant un échec de chargement avec un compte réellement vide. Confirmé indépendamment par Blind Hunter et Edge Case Hunter. **Décision Mel (2026-07-18) :** patch minimal — état d'erreur terse (texte + retry), cohérent avec le ton "efficace, factuel" de DESIGN.md, pas de nouvelle illustration/composant. [apps/web/src/views/NotesView.vue:26-56]
- [x] [Review][Patch] `NoteDetailView.vue` n'a pas d'état d'erreur/introuvable — seuls `v-if="isLoading"` et `v-else-if="note"` sont gérés, sans `v-else` final. Si la note n'existe pas, appartient à un autre utilisateur (404 `NOTE_NOT_FOUND` confirmé côté API), ou si l'id est malformé, `note` reste `undefined` et la page reste silencieusement vide (`<div class="p-6">` sans contenu). Confirmé indépendamment par Blind Hunter et Edge Case Hunter (vérifié en lisant la route API `notes/get.ts`/`note-service.ts`). **Décision Mel (2026-07-18) :** patch minimal — message terse "Note introuvable.", pas de nouvelle illustration/composant. [apps/web/src/views/NoteDetailView.vue:17-27]

- [x] [Review][Patch] `AppSidebar.vue` — le soulignement accent de l'item de nav actif ne s'affichera jamais : conflit de cascade CSS entre la classe statique toujours présente `border-transparent` et `active-class="border-accent ..."`. Confirmé indépendamment par l'Acceptance Auditor et l'Edge Case Hunter en compilant réellement le CSS Tailwind du projet — `.border-accent` est généré avant `.border-transparent` dans la feuille compilée, donc à spécificité égale la règle déclarée en dernier (`border-transparent`) l'emporte systématiquement. Viole AC5. Fix suggéré : forcer l'important sur la classe active (`active-class="!border-accent bg-surface-overlay font-medium"`) ou restructurer pour ne pas avoir les deux classes de couleur de bordure en compétition. Note connexe (Blind Hunter) : réutiliser `border-b` à la fois comme séparateur de ligne (`EntryRow`/`SkeletonRow`) et comme indicateur de sélection ici crée une ambiguïté sémantique à garder en tête en corrigeant. [apps/web/src/components/layout/AppSidebar.vue:109-110]
- [x] [Review][Patch] `notes.api.ts` — `unwrap<T>` diverge du contrat d'`auth.api.ts` que la story impose explicitement de suivre à l'identique (Task 2) : `auth.api.ts` lève aussi sur `res.data === null` avec un fallback `new Error('Empty API response')`, `notes.api.ts` ne vérifie que `res.error`. Le garde-fou contre une réponse malformée `{ data: null, error: null }` a disparu. Fix : aligner `unwrap<T>` sur le pattern exact d'`auth.api.ts`. [apps/web/src/api/notes.api.ts]
- [x] [Review][Patch] `lib/format.ts` — `formatEntryTimestamp` lève une `RangeError: Invalid time value` non interceptée si `iso` n'est pas une date parseable (vérifié en exécutant le code : `new Date('not-a-date')` puis `.format()`), plantant le rendu de `NoteRow`/`NoteDetailView`. Fix : valider ou envelopper dans un try/catch avec une valeur de repli. [apps/web/src/lib/format.ts:3-5]
- [x] [Review][Patch] `SkeletonRow.vue` — aucune annonce pour lecteurs d'écran pendant le chargement (pas de `role="status"`/`aria-live`/label), contrastant avec le soin apporté à l'accessibilité clavier d'`EntryRow` dans le même diff. Fix : ajouter `role="status" aria-live="polite"` avec un texte visuellement masqué ("Chargement…") sur le conteneur. [apps/web/src/components/ui/SkeletonRow.vue]

- [x] [Review][Defer] `notes.api.ts` — `unwrap()` lève directement `res.error` (un objet `ApiError`, pas une instance `Error`) — deferred, pre-existing : ce comportement est partagé avec `auth.api.ts`, le pattern de référence que la story impose de suivre à l'identique ; le corriger ici seul créerait une divergence, il faudrait le traiter dans les deux fichiers à la fois dans un changement dédié. [apps/web/src/api/notes.api.ts]

**Findings écartés au triage (10, cross-validés entre les 3 couches de revue)** : crash potentiel si `note.tags` est null/undefined (schéma Prisma `String[] @default([])`, toujours peuplé par `tagger-service.ts`) ; cast `route.params.id as string` non sécurisé (route `/notes/:id` simple, Vue Router ne peut jamais renvoyer un tableau ou une chaîne vide ici) ; garde `enabled` manquante sur `useNote` (même prémisse écartée) ; `queryKey` avec un `ComputedRef` non sérialisable (comportement documenté de `@tanstack/vue-query`, qui déréférence automatiquement) ; `id` non encodé dans l'URL (les ids sont toujours des UUID v4 via `crypto.randomUUID()`, aucun caractère spécial possible) ; CTA "Nouvelle note" inerte sans feedback (explicitement sanctionné par la Task 4 de cette story) ; `color-mix()` sans repli navigateur (fonctionnalité CSS désormais baseline, app mono-utilisateur) ; risque de débordement des `CategoryChip` (vocabulaire de tags fixe et court : task/idea/question/reflection) ; absence d'indicateur "+N" au-delà de 2 tags (explicitement sanctionné par la Task 3) ; résidus de breakpoint `md:` après migration vers `nav:` (recherche exhaustive du repo, aucun résidu trouvé).

## Dev Notes

### Stack correction — this is Vue 3, not React

`apps/web` is Vue 3 + Pinia + vue-router + `@tanstack/vue-query` + Tailwind (confirmed via `package.json` and existing `.vue` files), **not** React despite the epics.md AC wording using generic component names. `SkeletonRow`, `EntryRow`, `CategoryChip` are Vue SFCs (`.vue`), not `.tsx`. Architecture.md's canonical tree lists both a web (`.vue`) and mobile (`.tsx`) version of each `ui/` primitive — this story only touches the web ones.

### Gap found: no color defined for per-note tags (task/idea/question/reflection)

DESIGN.md's `cat-*` palette (`cat-notes`, `cat-dreams`, etc.) is **module-level** identity (Notes = blue, Dreams = purple, ...), not a per-tag palette for the `task`/`idea`/`question`/`reflection` values Story 2.1's tagger assigns to `Note.tags`. Nothing in DESIGN.md, EXPERIENCE.md, or the PRD defines a color per note-tag. **Decision made for this story:** every tag chip on a Note row uses `var(--color-cat-notes)` (the Notes module's own blue) for both the 15%-opacity background and full-opacity text, differentiated only by the tag's label text (e.g., "task", "idea"). This keeps the chip visually consistent with the established one-color-per-module system rather than inventing an undocumented sub-palette. **This is a judgment call, not a spec fact — flag for Mel's review** if a distinct color per tag is actually wanted; that would need new design tokens added to `DESIGN.md`/`tailwind.config.ts` first.

### UI copy: French, not the AC's literal English string

The epics.md AC gives the empty-state text in English ("No notes yet. Tap + to capture your first thought.") — this is DESIGN.md/EXPERIENCE.md's own convention of writing example microcopy in English even though the shipped UI is French (`AppSidebar.vue`'s nav labels — "Réglages", "Habitudes", "Entraînements" — and `LoginView.vue`'s form are already hardcoded French; `main.ts` sets `locale: 'fr'` as the i18n default). Follow that established precedent: ship the French translation given in AC3 above, hardcoded directly in the template (no `vue-i18n` `t()` calls — `apps/web/src/i18n/` doesn't exist yet; `main.ts` currently passes empty `messages: {}}`; introducing real i18n message files is out of this story's scope and no existing view uses the `t()` pattern yet).

### Pre-existing sidebar gaps this story corrects (Task 6)

Story 1.4 shipped a 2-tier sidebar (768px cutoff) against a spec that defines 3 tiers (768px, 1100px) and used a left-border active indicator against a spec that explicitly names "the active tab underline" as the accent color's use for navigation. These weren't bugs in 1.4 relative to *1.4's own ACs* (which only encoded the 768px threshold) — they're gaps against the fuller EXPERIENCE.md spec that this story's AC5 is the first to actually exercise. Fixing them here (Task 6) rather than leaving them is required for AC5 to be meaningfully testable at all — AC5 specifically says "at ≥1100px", which the current code can't distinguish from "at ≥768px".

### `NoteDetailView.vue` scope boundary

This story creates `NoteDetailView.vue` as a minimal read-only view (content + timestamp + chips) purely so AC4 ("the Note detail view opens") is true. Story 2.3's own AC4 explicitly lists the fuller requirements (last-modified timestamp, language display, edit button, delete button) — implement those in 2.3, not here, to avoid this story silently absorbing 2.3's scope.

### API layer — reuse, don't reinvent

`GET /api/v1/notes` already exists and is fully implemented (Story 2.1, `apps/api/src/routes/notes/list.ts` → `note-service.ts#list`), returning `{ data: Note[], error: null }` sorted `createdAt` desc — exactly what AC2/AC4 need, no backend changes required for this story. `GET /api/v1/notes/:id` also already exists (`note-service.ts#get`, 404 `NOTE_NOT_FOUND` if missing/not owned) for Task 5's `NoteDetailView.vue`. The `Note` type (`id, userId, content, tags, language, embedding, pendingTranscription, createdAt, updatedAt`) is already defined in `packages/types/src/entities.ts` — import it, don't redeclare it.

### Testing Requirements

No automated web test framework exists yet (see Task 7's last item) — verification for this story is manual browser exercise against the real dev server + Dockerized API, following Story 1.4's precedent. `typecheck`/`build`/`eslint` are the only automated gates available for `apps/web` today.

### Project Structure Notes

New files, all under `apps/web/src/`:
```
components/ui/SkeletonRow.vue
components/ui/CategoryChip.vue
components/ui/EntryRow.vue
components/notes/NoteRow.vue
api/notes.api.ts
composables/useNotes.ts
views/NoteDetailView.vue
lib/format.ts            # only if the timestamp helper is factored out for reuse — see Task 3
```
Modified:
```
views/NotesView.vue                    # stub replaced with real list/loading/empty rendering
router/index.ts                        # + /notes/:id route
components/layout/AppSidebar.vue       # 1100px breakpoint tier + underline active-state (Task 6)
tailwind.config.ts                     # + `nav: '1100px'` custom screen (Task 6)
```
Matches `architecture.md`'s canonical `apps/web/src/` tree for every file this story touches (`composables/useNotes.ts`, `api/notes.api.ts`, `views/NoteDetailView.vue`, `components/ui/{CategoryChip,EntryRow,SkeletonRow}.vue`, `components/notes/NoteRow.vue` are all listed there by name) — no new top-level directories except `lib/` if the timestamp helper is factored out (not in the canonical tree, but a reasonable, small addition if `NoteDetailView.vue`/Story 2.3 need the same formatter — keep it inline in `NoteRow.vue` instead if reuse doesn't actually materialize).

### References

- [Source: epics.md#Story 2.2] — user story statement and all 5 acceptance criteria (verbatim, English illustrative strings translated per the note above)
- [Source: epics.md#Story 2.3] — used to draw the `NoteDetailView.vue` scope boundary (Task 5)
- [Source: DESIGN.md#Components — entry-row, category-chip] — 56px row height, chip radius/padding/opacity spec
- [Source: DESIGN.md#Brand & Style] — "the accent... the active tab underline" — basis for Task 6's active-indicator change
- [Source: DESIGN.md#Do's and Don'ts] — category colour at 10–15% opacity for identity fills; accent reserved for the one primary action
- [Source: EXPERIENCE.md#State Patterns] — empty-state and loading-skeleton behavioral spec (verbatim empty-state example string)
- [Source: EXPERIENCE.md#Responsive & Platform, Web breakpoints] — the 768px/1100px 3-tier table motivating Task 6
- [Source: architecture.md#Project Structure & Boundaries] — canonical `apps/web/src/` tree (composables, api, views, components/ui, components/notes)
- [Source: architecture.md#Communication Patterns] — TanStack Query key convention (`['notes','list']`, `['notes','detail',id]`), `staleTime: 30_000`
- [Source: architecture.md#Process Patterns] — "Loading states — skeleton rows, not spinners"; "Display formatting is always client-side"
- [Source: architecture.md#Enforcement Guidelines / Anti-patterns] — no global loading state (use per-query `isLoading`)
- [Source: apps/web/src/views/LoginView.vue] — established convention: hardcoded French UI copy, no `vue-i18n` usage yet
- [Source: apps/web/src/api/auth.api.ts, api/client.ts] — established `unwrap<T>`/Axios-interceptor pattern this story's `notes.api.ts` follows
- [Source: apps/api/src/routes/notes/{list,get}.ts, services/note-service.ts] — existing, unmodified backend endpoints this story consumes (Story 2.1)
- [Source: packages/types/src/entities.ts, api.ts] — `Note`, `ApiResponse<T>` — reused as-is
- [Source: _bmad-output/implementation-artifacts/1-4-web-app-shell-login-page-auth-guard-design-tokens.md#Dev Notes, Dev Agent Record] — sidebar breakpoint history and the documented 2-tier simplification this story completes to 3 tiers

## Dev Agent Record

### Agent Model Used

claude-sonnet-5

### Debug Log References

| # | Issue | Resolution |
|---|-------|------------|
| 1 | Tailwind's opacity-modifier syntax (`bg-cat-notes/15`) does not work on the `cat-*` tokens because `tailwind.config.ts` maps them to raw-hex CSS custom properties (`--color-cat-notes: #4F7FFA`), not the `rgb(var(--x) / <alpha-value>)` form Tailwind needs to inject an alpha channel | `CategoryChip.vue` computes the 15%-opacity background with `color-mix(in srgb, ${color} 15%, transparent)` via an inline `:style` binding instead of a Tailwind utility class |
| 2 | `AppSidebar.vue`'s manual-collapse "expand" button (`»`, inside the icon rail) still used the old `md:block` (768px) visibility class after the rest of the sidebar was moved to the new `nav:` (1100px) breakpoint — would have shown the expand button between 768–1100px even though the rail is force-shown (not manually collapsed) in that range | Changed to `nav:block`, consistent with every other breakpoint reference in the file |
| 3 | Manual end-to-end browser verification (Task 7) could not be completed: Docker is inaccessible in this sandbox (`permission denied` on the socket) so the API+Postgres+Redis stack couldn't start, and installing a headless-browser fallback (Playwright/Chromium) failed for the same reason (`sudo` requires a password, unavailable) | Verified what's possible without a browser or backend: `vue-tsc` typecheck clean, full `vite build` clean (compiles every touched SFC's template against its script types), `pnpm dev` boots and serves the app shell (`curl` confirmed HTTP 200 with the Vite HMR client injected). Disclosed as an incomplete verification step in Task 7 rather than silently marked done — flagged for Mel/reviewer to run the manual flow with Docker access before merging |

### Completion Notes List

All 7 tasks complete, all 5 ACs implemented:

- **What was verified:** `vue-tsc --noEmit` (typecheck) clean; `vite build` (production) clean — this compiles every new/touched `.vue` SFC's `<template>` against its `<script setup>` types, a meaningful correctness signal even without a running browser; `eslint` reports zero errors in every `.ts`/`.js` file this story touches (the one pre-existing error is in untouched `main.ts`, confirmed via `git status`; `.vue` files are project-wide unlinted by the current flat ESLint config — true of pre-existing `App.vue`/`LoginView.vue` too, not introduced by this story); `pnpm --filter @nexus/web dev` boots and serves the app shell without a server-side or transform error.
- **What was not verified:** the authenticated browser flow (skeleton rows → real list/empty state against live data, `/notes/:id` navigation, sidebar breakpoint transitions and the underline treatment at real viewport widths) — Docker is inaccessible in this sandbox and no headless browser could be installed either (see Debug Log #3). This is a **materially larger** verification gap than Story 2.1's disclosed curl-smoke-test gap: none of this story's UI has been visually confirmed to render correctly. Recommend running Task 7's manual flow with Docker access before treating this story as done.
- **Two real gaps were caught by re-reading the story/existing code, not by a test run** — the Tailwind opacity-modifier issue (Debug Log #1) would have shipped a broken (invisible/wrong) `CategoryChip` background, and the stale `md:block` on the sidebar's expand button (Debug Log #2) would have shown a manual-collapse toggle in a breakpoint range where collapsing isn't meaningful. Both are the kind of visual-only bugs a headless browser check (had one been available) would have caught immediately — reinforcing why the disclosed verification gap above matters and shouldn't be treated as a formality.
- **Design decisions made without a spec answer, both flagged in Dev Notes for Mel's review:** (1) all note-tag chips (task/idea/question/reflection) reuse the Notes module's `cat-notes` blue, differentiated only by label — no per-tag palette exists anywhere in DESIGN.md; (2) the empty-state copy and all new UI text is hardcoded French (matching `LoginView.vue`/`AppSidebar.vue`'s established convention), translating the AC's illustrative English string rather than shipping it literally.
- **Pre-existing Story 1.4 gaps corrected here, not just worked around:** `AppSidebar.vue`'s responsive breakpoint went from a 2-tier system (768px cutoff) to the full 3-tier system EXPERIENCE.md specifies (768px, 1100px), and the active-nav-item indicator changed from a left border to an accent underline per DESIGN.md's explicit "active tab underline" language — both were necessary for AC5 to be meaningfully testable at all, not scope creep.
- `NoteDetailView.vue` is intentionally minimal (read-only: content, timestamp, tag chips) — edit/delete/language/last-modified display are Story 2.3's explicit scope; building them here would have silently absorbed that story's work.

### File List

**New:**
- `apps/web/src/components/ui/SkeletonRow.vue`
- `apps/web/src/components/ui/CategoryChip.vue`
- `apps/web/src/components/ui/EntryRow.vue`
- `apps/web/src/components/notes/NoteRow.vue`
- `apps/web/src/api/notes.api.ts`
- `apps/web/src/composables/useNotes.ts`
- `apps/web/src/views/NoteDetailView.vue`
- `apps/web/src/lib/format.ts`

**Modified:**
- `apps/web/src/views/NotesView.vue` (stub replaced with loading/list/empty-state rendering)
- `apps/web/src/router/index.ts` (+ `/notes/:id` route)
- `apps/web/src/components/layout/AppSidebar.vue` (1100px breakpoint tier, underline active-state)
- `apps/web/tailwind.config.ts` (+ `nav: '1100px'` custom screen)

### Change Log

- 2026-07-18: Story 2.2 implemented — `SkeletonRow`/`CategoryChip`/`EntryRow` reusable UI primitives; `notes.api.ts` + `useNotes.ts` (`useNotesList`, `useNote`) following the established Axios/TanStack Query patterns; `NoteRow.vue` and a real `NotesView.vue` (loading skeletons, list, empty state with French copy); a minimal read-only `NoteDetailView.vue` behind a new `/notes/:id` route; `AppSidebar.vue` corrected to EXPERIENCE.md's full 3-tier responsive breakpoint (768px/1100px) with an accent-underline active-state, completing a gap left by Story 1.4. Verified via clean typecheck/build/lint; full authenticated browser verification could not be completed in this sandbox (no Docker, no installable headless browser) — disclosed in Task 7 and Debug Log #3, flagged for a follow-up manual check before this story is truly done. Status → review.
