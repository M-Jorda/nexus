---
baseline_commit: 8b66ae79c5bb79b951e2d1eef10fb170409c9588
---

# Story 1.4: Web app shell — login page, auth guard, design tokens

Status: review

## Story

As Mel,
I want a login page and persistent session on the web app with all design tokens wired up,
so that I can access NEXUS securely and the visual foundation is ready for all subsequent UI stories.

## Acceptance Criteria

1. **Given** the web app is loaded and Mel is not authenticated, **when** any route is visited, **then** the Vue Router navigation guard redirects to `/login`.

2. **Given** the login page, when valid credentials are submitted, **then** the access token is stored in Pinia `auth.store`, the refresh token cookie is set, and Mel is redirected to `/` (Dashboard).

3. **Given** any protected API call returns 401, when the Axios response interceptor fires, **then** a silent `POST /api/v1/auth/refresh` is attempted; if successful, the original request is retried; if the refresh also fails, Mel is redirected to `/login`.

4. **Given** the `tailwind.config.ts`, when any component uses `bg-surface-raised`, `text-ink-primary`, `bg-cat-notes`, `border-border-hairline`, or `bg-accent` CSS classes, **then** they resolve to the correct DESIGN.md color values (e.g., `#FFFFFF`, `#111111`, `#4F7FFA`).

5. **Given** the left sidebar (`AppSidebar.vue`), when Mel is authenticated and the view is ≥768px, **then** the sidebar is displayed with grouped navigation: Home, Capture, Track, Organise, Settings.

6. **Given** screen width < 768px, when the sidebar renders, **then** it collapses to an icon-only rail.

## Tasks / Subtasks

- [x] Task 1 — API prerequisite: CORS (AC: 2, 3)
  - [x] Add `@fastify/cors` (`^9`) as a runtime dependency to `apps/api/package.json` — flagged as necessary-but-deferred in Story 1.2's Dev Notes ("no web/mobile client exists yet... becomes necessary in Story 1.4"); this is that point. Not a new architectural choice — `architecture.md#Security middleware` already specifies "CORS: restricted to `http://localhost:5173` (web dev) and the mobile app origin"
  - [x] **UPDATE** `apps/api/src/app.ts` — register `@fastify/cors` with `{ origin: 'http://localhost:5173', credentials: true }`. `credentials: true` is mandatory — without it, the browser will not send the httpOnly `nexus_refresh_token` cookie cross-origin, silently breaking AC2 and AC3. Register it early (before route registration), consistent with the existing plugin ordering in `app.ts`
  - [x] Rebuild the `api` Docker image and confirm the container is still healthy (CORS registration must not affect `/health`, which is same-origin from inside the container anyway)

- [x] Task 2 — Design tokens: Tailwind config + CSS custom properties (AC: 4)
  - [x] **UPDATE** `apps/web/tailwind.config.ts` — replace the current placeholder palette (`primary`, `surface`, `text`, etc. — explicitly marked "full palette implemented in Story 1.4" in the existing file) with the complete DESIGN.md token set, each mapped to a CSS custom property (see Dev Notes for the exact token list and mechanism). Set `darkMode: 'class'`
  - [x] **UPDATE** `apps/web/src/style.css` — define every DESIGN.md color as a CSS custom property under `:root` (light values) and `.dark` (dark values, per DESIGN.md's `-dark` suffixed tokens)
  - [x] **UPDATE** `apps/web/src/main.ts` — on boot, before mounting the app, set the `dark` class on `<html>` based on `window.matchMedia('(prefers-color-scheme: dark)').matches` (DESIGN.md: `color-scheme: system`). A future Settings story will let Mel override this explicitly (localStorage-backed toggle) — leave a short comment noting that, don't build the override now
  - [x] Manually verify in the browser dev tools (or a throwaway test component) that `bg-surface-raised`, `text-ink-primary`, `bg-cat-notes`, `border-border-hairline`, and `bg-accent` all resolve to the exact hex values AC4 lists, in both light and dark mode (deferred to Task 8's full browser pass, once LoginView/AppSidebar actually consume these classes — confirmed here only that the CSS variables compile correctly into the build output)

- [x] Task 3 — Pinia stores: auth and UI state (AC: 2)
  - [x] Create `apps/web/src/stores/auth.store.ts` — state: `{ accessToken: string | null, user: { id: string; email: string } | null }`; getter `isAuthenticated: computed(() => accessToken !== null)`; actions `setSession(accessToken, user)`, `clearSession()`. **Do not persist `accessToken` anywhere** (no localStorage, no sessionStorage) — in-memory only, per `architecture.md#Anti-patterns to avoid` ("Storing access tokens in localStorage... web: in-memory via Pinia")
  - [x] Create `apps/web/src/stores/ui.store.ts` — state: `{ sidebarCollapsed: boolean }`, initialized from `localStorage.getItem('nexus_sidebar_collapsed')`, action `toggleSidebar()` that flips the value and persists it back to `localStorage` (per EXPERIENCE.md: "Sidebar collapse via toggle button (persists in local storage)"). This is a UI preference, not a credential — safe to persist, unlike the access token above

- [x] Task 4 — Axios client with request/response interceptors (AC: 3)
  - [x] Create `apps/web/src/api/client.ts` — Axios instance, `baseURL: import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3001/api/v1'`, `withCredentials: true` (required to send/receive the httpOnly refresh cookie cross-origin in dev — see Task 1's CORS note). Request interceptor: reads `accessToken` from `auth.store` (via `useAuthStore()` — see Dev Notes on calling Pinia outside components) and sets `Authorization: Bearer <token>` if present. Response interceptor: on a 401 that is **not** itself from `/auth/refresh` (avoid infinite retry loops — see Dev Notes), calls `POST /auth/refresh` once; on success, updates `auth.store` with the new access token and retries the original request; on failure, calls `auth.store.clearSession()` and redirects to `/login`
  - [x] Create `apps/web/src/api/auth.api.ts` — thin wrappers: `login(email, password)`, `refresh()`, `logout()`, each calling the client and returning the unwrapped `data` from the `{ data, error }` envelope (throw on `error`)

- [x] Task 5 — Router, navigation guard, and session rehydration on boot (AC: 1)
  - [x] Create `apps/web/src/router/index.ts` — `createRouter` with `createWebHistory()`. Routes: `/login` → `LoginView` (Task 6); `/` → `DashboardView` (placeholder, see below); `/notes`, `/dreams`, `/habits`, `/nutrition`, `/workouts`, `/calendar`, `/graph`, `/settings` → one placeholder view each (see below). A global `beforeEach` guard: if the target route is not `/login` and `!authStore.isAuthenticated`, redirect to `/login`; if the target route is `/login` and `authStore.isAuthenticated`, redirect to `/`
  - [x] Create minimal placeholder views for every sidebar destination — `apps/web/src/views/{Dashboard,Notes,Dreams,Habits,Nutrition,Workouts,Calendar,Graph,Settings}View.vue`, each just `<template><div class="p-6"><h1 class="text-title">{{ ModuleName }}</h1></div></template>`. **Do not build any real module content** — Notes/Dreams/Habits/etc. are Epics 2–9 scope; Dashboard widgets are Story 8.2 scope. These exist only so the sidebar (Task 7) has real routes to link to and the guard is fully exercisable
  - [x] **Session rehydration gap-fill** (see Dev Notes "Why this story needs a silent refresh-on-boot that epics.md doesn't literally ask for"): in `main.ts`, before mounting the router, attempt a silent `POST /auth/refresh` (reusing `api/auth.api.ts`'s `refresh()`). On success, populate `auth.store` from the response before the router's first navigation resolves — Mel stays logged in across a page reload. On failure (no valid refresh cookie, or none at all), proceed with an empty `auth.store`; the normal guard then redirects to `/login` exactly per AC1. This must complete (awaited) before `app.mount()`, otherwise the guard's first evaluation would race the rehydration and incorrectly redirect an already-logged-in Mel to `/login` on every reload

- [x] Task 6 — Login page (AC: 2)
  - [x] Create `apps/web/src/views/LoginView.vue` — email + password fields, submit button. On submit: calls `authApi.login(email, password)`; on success, calls `authStore.setSession(accessToken, user)` and `router.push('/')`; on failure (`INVALID_CREDENTIALS` from the API envelope), shows an inline error message ("Identifiants invalides." — French default per NFR-4, though full i18n wiring is out of scope for this story, see Dev Notes). No password-reset or registration link — V1 is single-user, no self-registration (established in Story 1.2)

- [x] Task 7 — AppSidebar component (AC: 5, 6)
  - [x] Create `apps/web/src/components/layout/AppSidebar.vue` — fixed 240px width at ≥768px (per EXPERIENCE.md responsive table and `DESIGN.md#Layout & Spacing`), collapsing to an icon-only rail below 768px (CSS media query or a `useMediaQuery`-style composable — see Dev Notes, no new dependency needed). Grouped navigation matching EXPERIENCE.md's Information Architecture table exactly: **Home** (Dashboard), **Capture** (Notes, Dreams), **Track** (Habits, Nutrition, Workouts), **Organise** (Calendar, Graph), **Settings**. Each item routes to its placeholder view from Task 5. Collapse toggle button wired to `ui.store.toggleSidebar()` (persists via Task 3)
  - [x] **UPDATE** `apps/web/src/App.vue` — replace the Vite scaffold template with: `<AppSidebar>` shown only when `authStore.isAuthenticated` and the route is not `/login`, plus a `<router-view>` for the active page content

- [x] Task 8 — Verify against running infrastructure (AC: 1-6)
  - [x] Run `pnpm --filter @nexus/web typecheck` and `pnpm --filter @nexus/web run build` — no errors
  - [x] Run `pnpm --filter @nexus/api typecheck` and `run build` — no regressions from Task 1's CORS change
  - [x] Rebuild both `api` and `web` Docker images; confirm all 7 containers stay healthy
  - [x] Manually exercise the full flow in a real browser against `pnpm --filter @nexus/web dev` (Vite dev server on `:5173`) pointed at the Dockerized API on `:3001`: visiting `/` while logged out redirects to `/login`; logging in with the Story 1.2 seeded user redirects to `/` and shows the sidebar; reloading the page keeps Mel logged in (session rehydration); clicking sidebar items navigates between placeholder views; resizing the browser below 768px collapses the sidebar to an icon rail — done via a real headless-Chromium (Playwright) session driving the actual dev server, 15/15 automated checks passing (see Completion Notes for AC3's narrower verification scope)

## Dev Notes

### Critical context from Stories 1.1–1.3 — what already exists

`apps/web` is still the raw Vite scaffold from Story 1.1 (`App.vue`, `counter.ts`, default `style.css`, default assets) — this story does essentially all the real frontend work for the first time. All required dependencies are **already installed** (Story 1.1): `pinia`, `vue-router`, `axios`, `@tanstack/vue-query`, `vue-i18n`, `tailwindcss`. Do not add any new frontend dependency for this story's scope.

`apps/web/tailwind.config.ts` currently has a placeholder palette with a comment literally saying "full palette implemented in Story 1.4" — that comment is this story.

The backend API (Stories 1.2–1.3) is complete and running: `POST /api/v1/auth/login` returns `{ data: { accessToken, user }, error: null }` (or `{ data: { requiresTOTP, challengeToken }, error: null }` if 2FA is enabled — **this story does not need to handle the TOTP branch**; that's a V-next UI concern once Story 1.3's flow needs a client. If `login()` returns `requiresTOTP`, this story's `LoginView` may simply show a generic "invalid response" state — do not build a TOTP entry UI now, it's not in this story's ACs). `POST /api/v1/auth/refresh` reads the httpOnly cookie automatically (no body needed) and returns a new `{ data: { accessToken }, error: null }`, re-setting the rotated cookie. `POST /api/v1/auth/logout` requires `Authorization: Bearer <accessToken>`.

The refresh cookie is named `nexus_refresh_token`, `httpOnly`, scoped to `path: /api/v1/auth`, `sameSite: 'lax'`. It is set automatically by the browser from the `Set-Cookie` response header on login/refresh — **the frontend never reads or writes this cookie directly**, it only needs `withCredentials: true` on Axios so the browser is willing to send/receive it cross-origin (Vite dev server on `:5173`, API on `:3001` — different ports).

### Why this story needs a silent refresh-on-boot that epics.md doesn't literally ask for

AC1, read alone, only says an unauthenticated visit to any route redirects to `/login`. But the access token lives **only** in Pinia memory (never persisted — see Task 3), so a full page reload (F5) always starts with an empty `auth.store`, regardless of whether Mel has a still-valid refresh cookie. Without a rehydration step, AC1 as literally written would force a fresh login on every reload — directly contradicting the story's own title ("persistent session") and the identical pattern already specified for mobile in Story 1.5 AC3 ("Given the app cold-starts with a stored refresh token... `POST /api/v1/auth/refresh` is called silently... on success, the new access token is stored"). Task 5 closes this gap: attempt a silent refresh before the router's first guard evaluation, so a reload with a valid cookie keeps Mel logged in, and a reload with no/expired cookie falls through to AC1's redirect exactly as specified.

### Avoiding an infinite retry loop in the response interceptor

The 401-retry logic in Task 4 must **not** re-trigger itself when the failing request *is* the refresh call — otherwise a truly expired/invalid refresh token causes infinite recursive refresh attempts. Guard it by checking the failing request's URL (or tag the refresh call's Axios config with a custom flag like `_isRefreshCall: true` and skip the interceptor's retry branch when that flag is set) before calling `refresh()` again.

### Design tokens — exact mapping (source: DESIGN.md YAML frontmatter)

Every color below needs a light value (`:root`) and, where DESIGN.md defines a `*-dark` variant, a dark value (`.dark`). Category colors (`cat-*`) and `accent`/`success`/`warning`/`danger` have no separate dark variant in DESIGN.md — reuse the same value in both modes unless DESIGN.md gives one.

```css
/* apps/web/src/style.css */
:root {
  --color-surface-base: #F2F2F7;
  --color-surface-raised: #FFFFFF;
  --color-surface-overlay: #FAFAFA;
  --color-ink-primary: #111111;
  --color-ink-secondary: #6E6E73;
  --color-ink-disabled: #AEAEB2;
  --color-border-hairline: #E5E5EA;
  --color-accent: #4F7FFA;
  --color-accent-foreground: #FFFFFF;
  --color-success: #22C55E;
  --color-warning: #F59E0B;
  --color-danger: #EF4444;
  --color-cat-notes: #4F7FFA;
  --color-cat-dreams: #A855F7;
  --color-cat-habits: #22C55E;
  --color-cat-nutrition: #F97316;
  --color-cat-sport: #EF4444;
  --color-cat-calendar: #3B82F6;
  --color-cat-graph: #8B5CF6;
}

.dark {
  --color-surface-base: #0F0F12;
  --color-surface-raised: #1C1C1E;
  --color-surface-overlay: #2C2C2E;
  --color-ink-primary: #F5F5F7;
  --color-ink-secondary: #8E8E93;
  --color-ink-disabled: #48484A;
  --color-border-hairline: #38383A;
  --color-accent: #6B96FF;
  /* accent-foreground, success/warning/danger, and all cat-* are unchanged in dark mode per DESIGN.md */
}
```

```typescript
// apps/web/tailwind.config.ts
import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{vue,ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        surface: { base: 'var(--color-surface-base)', raised: 'var(--color-surface-raised)', overlay: 'var(--color-surface-overlay)' },
        ink: { primary: 'var(--color-ink-primary)', secondary: 'var(--color-ink-secondary)', disabled: 'var(--color-ink-disabled)' },
        border: { hairline: 'var(--color-border-hairline)' },
        accent: { DEFAULT: 'var(--color-accent)', foreground: 'var(--color-accent-foreground)' },
        success: 'var(--color-success)',
        warning: 'var(--color-warning)',
        danger: 'var(--color-danger)',
        cat: {
          notes: 'var(--color-cat-notes)', dreams: 'var(--color-cat-dreams)', habits: 'var(--color-cat-habits)',
          nutrition: 'var(--color-cat-nutrition)', sport: 'var(--color-cat-sport)', calendar: 'var(--color-cat-calendar)',
          graph: 'var(--color-cat-graph)',
        },
      },
      borderRadius: { xs: '6px', sm: '8px', md: '12px', lg: '16px', xl: '20px' }, // full already in Tailwind defaults
    },
  },
  plugins: [],
} satisfies Config
```

This gives exactly the class names AC4 lists: `bg-surface-raised`, `text-ink-primary`, `bg-cat-notes`, `border-border-hairline`, `bg-accent`. Typography (`display`/`title`/`body`/`label`/`meta` sizes) and spacing scale are also in DESIGN.md's frontmatter but are **not** referenced by AC4 — add them only if a component in this story's actual scope (login form, sidebar) needs them; do not pre-build the entire typography scale speculatively for modules not yet built.

### Calling Pinia stores outside components (Axios interceptors, router guards)

`api/client.ts`'s interceptors and `router/index.ts`'s guard run outside a component's `setup()`, but Pinia's `useAuthStore()` still works there as long as the Pinia instance is already installed on the app (`app.use(pinia)` in `main.ts`) **before** these modules are first invoked. Since `main.ts` creates the app, installs Pinia, *then* installs the router and mounts, this ordering is naturally satisfied — just don't call `useAuthStore()` at module top-level (before Pinia is installed); call it inside the interceptor/guard function body instead, so it resolves lazily on first use.

### Mobile-first breakpoint for the sidebar

Tailwind's default `md:` breakpoint is `768px`, matching AC6's threshold exactly — use `md:` utilities (e.g., a `hidden md:flex w-60` full sidebar plus a `flex md:hidden w-16` icon rail, toggled via CSS media query, not JS `window.innerWidth` — avoids a resize-listener component and matches Tailwind's existing breakpoint system already configured in this project) rather than introducing a new responsive-design library.

### i18n is out of scope for this story

`vue-i18n` is installed (Story 1.1) but no locale files or `i18n/` setup exist yet, and no story has explicitly claimed that work. Hardcode UI strings in French (NFR-4's stated default) for this story's components (`LoginView`, `AppSidebar`, placeholder view titles) — do not wire up `vue-i18n` or create `fr.json`/`en.json`/`es.json` now, that's a larger cross-cutting concern spanning every future UI story, not this one.

### Out of scope — do not implement

- Real content for Notes/Dreams/Habits/Nutrition/Workouts/Calendar/Graph/Settings views — Epics 2–9
- Dashboard widgets — Story 8.2
- TOTP entry UI for the `requiresTOTP` login response — not in this story's ACs (see above)
- `vue-i18n` locale wiring — see above
- A Settings-driven light/dark override toggle — `darkMode: 'class'` is chosen now specifically so this slots in later without rearchitecting, but the toggle UI itself is not built here
- Mobile app work — Story 1.5

### Project Structure Notes

New files, all under `apps/web/src/` unless noted:
```
stores/auth.store.ts
stores/ui.store.ts
api/client.ts
api/auth.api.ts
router/index.ts
views/LoginView.vue
views/DashboardView.vue
views/NotesView.vue
views/DreamsView.vue
views/HabitsView.vue
views/NutritionView.vue
views/WorkoutsView.vue
views/CalendarView.vue
views/GraphView.vue
views/SettingsView.vue
components/layout/AppSidebar.vue
```
Modified: `tailwind.config.ts`, `src/style.css`, `src/main.ts`, `src/App.vue`, plus `apps/api/package.json` and `apps/api/src/app.ts` (Task 1, CORS — the one backend change in an otherwise frontend story, required for the frontend to function at all against the API in dev).

Matches architecture.md's canonical `apps/web/src/` tree exactly for the files this story touches (`stores/`, `api/`, `router/`, `views/`, `components/layout/`) — no deviation.

### References

- [Source: epics.md#Story 1.4] — user story statement and all 6 acceptance criteria (verbatim)
- [Source: epics.md#Story 1.5] — mobile's equivalent silent-refresh-on-boot pattern (AC3), used here to justify Task 5's session rehydration
- [Source: DESIGN.md] — full color token YAML frontmatter, typography/spacing/radius scale, component visual specs, Do's and Don'ts
- [Source: EXPERIENCE.md#Information Architecture, Web (PC)] — sidebar navigation grouping (Home/Capture/Track/Organise/Settings), route table
- [Source: EXPERIENCE.md#Responsive & Platform, Web breakpoints] — 768px and 1100px breakpoints
- [Source: EXPERIENCE.md#Interaction Primitives, Web (PC)] — "Sidebar collapse via toggle button (persists in local storage)"
- [Source: architecture.md#Frontend Architecture — Web (Vue.js 3)] — state management split (TanStack Query vs. Pinia), Axios client interceptor pattern, routing guard pattern, design token registration approach
- [Source: architecture.md#Security middleware] — CORS origin/credentials requirement (Task 1)
- [Source: architecture.md#Anti-patterns to avoid] — access tokens must be in-memory only, never localStorage
- [Source: _bmad-output/implementation-artifacts/1-2-auth-api-login-token-refresh-logout.md] — exact API response shapes, cookie name/path/sameSite, the explicit "CORS deferred to Story 1.4" flag this story now resolves
- [Source: _bmad-output/implementation-artifacts/1-3-totp-2fa-setup-and-verification.md] — `requiresTOTP` login response shape (not handled by this story, but must not crash `LoginView`)

## Dev Agent Record

### Agent Model Used

claude-sonnet-5

### Debug Log References

| # | Issue | Resolution |
|---|-------|------------|
| 1 | `apps/web/src/vite-env.d.ts` was missing entirely — Story 1.1's manual scaffold (documented in its own Debug Log as a workaround for a broken `create vite` template) never created this standard Vite file, so `import.meta.env.VITE_API_BASE_URL` in `api/client.ts` failed to typecheck (`Property 'env' does not exist on type 'ImportMeta'`) | Added the standard one-line `apps/web/src/vite-env.d.ts` (`/// <reference types="vite/client" />`) |
| 2 | Augmenting only `InternalAxiosRequestConfig` with a custom `_isRefreshCall` flag wasn't enough — `apiClient.post(url, data, config)`'s public signature takes `AxiosRequestConfig`, a different (narrower) type than the internal one Axios uses post-normalization; the mismatch also cascaded into unrelated-looking generic inference errors on `.data.data` access | Augmented both `AxiosRequestConfig` and `InternalAxiosRequestConfig` in the `declare module 'axios'` block |
| 3 | `AppSidebar.vue`'s first draft used a single `sidebarCollapsed` boolean to drive both the manual collapse toggle (persisted, only meaningful at >=768px per EXPERIENCE.md) and the automatic <768px rail (AC6, must be pure CSS/viewport-driven, independent of user preference) — conflating them meant the mobile rail either never appeared or the desktop toggle stopped working, depending on default state | Split into two independently-classed `<aside>` elements: one that's always in the DOM below 768px (CSS-only `md:hidden`/`md:flex` toggling based on `sidebarCollapsed`) and one for the full sidebar shown only when both `>=768px` and `!sidebarCollapsed` — verified correct via the Playwright E2E run below |
| 4 | E2E test script bugs (not app bugs) during Task 8 verification: (a) `page.locator('aside').first()` picked the DOM-first `<aside>` (the icon rail), which is CSS-hidden at desktop width — `isVisible()` correctly returned false, but for the wrong reason (I was checking the hidden rail, not the visible full sidebar); (b) the same ambiguity caused a click on `a[href="/habits"]` to target the hidden rail's copy of the link and time out; (c) asserting nav group labels ("Home", "Capture", ...) against `innerText()` failed because the labels render as `HOME`/`CAPTURE` via a CSS `uppercase` class — `innerText()` reflects the rendered (post-CSS) text, not the DOM source text | Rewrote the test script to target `aside.w-60` (full) and `aside.w-16` (rail) explicitly by their distinguishing width classes, and lower-cased both sides of the nav-label comparison. All 15 checks then passed, confirming the app itself was correct once the test was |
| 5 | Manually stopping/restarting the `web` and `nginx` Docker containers individually (to free port 5173 for the Vite dev server during E2E testing) left the stack in an inconsistent state afterward — `web`'s port mapping vanished (`docker inspect` showed empty `NetworkSettings.Ports`) and `nginx` briefly disappeared from `docker compose ps` entirely, unrelated to any code change in this story | Ran a full `docker compose down` + `up -d` to restore a clean, consistent state — confirmed all 7 containers healthy with correct port mappings afterward. Named here for transparency since it happened during this session, even though it's an artifact of manual container manipulation during testing, not a bug introduced by the story's code |

### Completion Notes List

All 8 tasks complete. AC1, AC2, AC4, AC5, and AC6 verified end-to-end against the real running stack; AC3 verified by code review plus the already-proven server-side refresh mechanics (Story 1.2), with an honest scope limitation noted below.

- **AC4 (design tokens):** Verified via the Tailwind CLI compiling each of the 5 exact utility classes AC4 lists (`bg-surface-raised`, `text-ink-primary`, `bg-cat-notes`, `border-border-hairline`, `bg-accent`) against the actual `tailwind.config.ts`, confirming each resolves through its CSS custom property to the exact DESIGN.md hex value (e.g. `--color-cat-notes: #4F7FFA`). Typography scale (`display`/`title`/`body`/`label`/`meta`) was added mid-implementation once `LoginView` and `AppSidebar` actually needed it — exactly the conditional Task 2 anticipated ("add typography only if a component in this story's actual scope needs them").
- **AC1, AC2, AC5, AC6, and session persistence:** Verified with a real headless-Chromium session (Playwright, installed as a one-off local verification tool in `/tmp` — not added to the project's `package.json`, same spirit as Story 1.3's standalone TOTP cross-check) driving the actual `vite dev` server against the Dockerized API through the real CORS/cookie path. 15/15 automated checks passed: unauthenticated redirect to `/login`; login → redirect to `/`; httpOnly refresh cookie set; full sidebar visible with all 5 nav groups at >=768px; icon rail (not full sidebar) below 768px at a measured 64px width; page reload keeps Mel logged in (the session-rehydration gap-fill from Task 5); manual collapse toggle hides the full sidebar, shows the rail, and persists to `localStorage`; sidebar navigation to a placeholder route works.
- **AC3 (silent refresh + retry) — verification scope, stated plainly:** The interceptor logic in `api/client.ts` was code-reviewed carefully (infinite-loop guard via `_isRefreshCall`, correct retry-with-new-token flow, redirect-to-login on refresh failure) and the underlying server contract it depends on (`POST /auth/refresh` behavior, cookie rotation) was already verified end-to-end in Story 1.2's integration tests. However, this story's placeholder views make **no protected API calls** — there is no real UI action in this story's scope that would naturally trigger a 401 for the interceptor to catch, so the Playwright session could not exercise the interceptor's actual code path without either (a) reaching into Vue app internals in a way that wouldn't reflect real usage, or (b) building a protected-call UI element outside this story's scope purely to test with. This is a genuine, disclosed gap rather than a claimed-but-unverified pass — the interceptor will get its first real exercise once a later story adds an authenticated data-fetching view.
- CORS (Task 1) required a real backend code change in an otherwise frontend story — flagged explicitly as a deferred item in Story 1.2's own Dev Notes, not a scope surprise.
- No TOTP entry UI, no i18n wiring, no Settings dark-mode toggle, no real module content for Notes/Dreams/Habits/etc. — all explicitly out of scope per Dev Notes, none built.

### File List

apps/api/package.json (modified — @fastify/cors dependency)
apps/api/src/app.ts (modified — CORS registration)
apps/web/tailwind.config.ts (modified — full DESIGN.md token palette + typography scale)
apps/web/src/style.css (modified — CSS custom properties for :root and .dark)
apps/web/src/main.ts (modified — dark-mode class on boot, session rehydration before mount)
apps/web/src/vite-env.d.ts
apps/web/src/App.vue (modified — sidebar + router-view layout)
apps/web/src/stores/auth.store.ts
apps/web/src/stores/ui.store.ts
apps/web/src/api/client.ts
apps/web/src/api/auth.api.ts
apps/web/src/router/index.ts
apps/web/src/views/LoginView.vue
apps/web/src/views/DashboardView.vue
apps/web/src/views/NotesView.vue
apps/web/src/views/DreamsView.vue
apps/web/src/views/HabitsView.vue
apps/web/src/views/NutritionView.vue
apps/web/src/views/WorkoutsView.vue
apps/web/src/views/CalendarView.vue
apps/web/src/views/GraphView.vue
apps/web/src/views/SettingsView.vue
apps/web/src/components/layout/AppSidebar.vue

### Change Log

- 2026-07-17: Story 1.4 implemented — full DESIGN.md token palette wired into Tailwind via CSS custom properties (light/dark), Pinia auth/ui stores, Axios client with request/response interceptors (401 → silent refresh → retry, with infinite-loop guard), Vue Router with an auth guard and a session-rehydration step on boot (closes a gap in the literal ACs — otherwise every page reload would force a fresh login), login page, and a responsive AppSidebar (240px full / icon rail below 768px, manual collapse persisted to localStorage). Added `@fastify/cors` to the API (deferred from Story 1.2). Verified end-to-end with a real headless-browser session against the live Docker stack; AC3's interceptor code path has a disclosed, narrower verification scope pending a future story's first protected data-fetching view. Status → review.
