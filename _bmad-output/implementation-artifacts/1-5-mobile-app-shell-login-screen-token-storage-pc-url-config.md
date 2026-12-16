---
baseline_commit: 8b66ae79c5bb79b951e2d1eef10fb170409c9588
---

# Story 1.5: Mobile app shell — login screen, token storage, PC URL config

Status: review

## Story

As Mel,
I want a login screen on my mobile app with persistent authentication and a way to configure my PC's IP address,
so that the mobile app connects to my NEXUS PC server and maintains my session without re-login.

## Acceptance Criteria

1. **Given** the mobile app is launched cold with no stored refresh token, **when** the root layout `_layout.tsx` evaluates auth state, **then** the user is navigated to `/(auth)/login`.

2. **Given** valid credentials are submitted on the login screen, **when** the response contains an access token and refresh token, **then** the access token is stored in Zustand `auth.store` (in-memory), the refresh token is saved to Expo SecureStore under key `nexus_refresh_token`, and the user is navigated to the `(tabs)` layout.

3. **Given** the app cold-starts with a stored refresh token, **when** the app initialises, **then** `POST /api/v1/auth/refresh` is called silently; on success, the new access token is stored and the user enters the main tab layout; on failure, the user is shown the login screen.

4. **Given** no PC base URL is configured, **when** the login screen is shown, **then** a "Configure your PC address" link is visible that navigates to `settings/index.tsx` where `pcBaseUrl` can be entered and saved to Zustand `ui.store`.

5. **Given** a 401 Axios response, **when** the interceptor fires and refresh succeeds, **then** the original request is retried with the new access token without user interruption.

## Tasks / Subtasks

- [x] Task 1 — Backend prerequisite: refresh token support without cookies (AC: 2, 3)
  - [x] **UPDATE** `apps/api/src/routes/auth/login.ts` — include `refreshToken` directly in the JSON response body (`{ data: { accessToken, refreshToken, user }, error: null }`) in addition to (not instead of) setting the httpOnly cookie. Web (Story 1.4) already ignores extra response fields it doesn't read, so this is additive and non-breaking for the existing web client
  - [x] **UPDATE** `apps/api/src/schemas/auth-schema.ts` — add `refreshBodySchema = z.object({ refreshToken: z.string().optional() })` for the refresh route's now-optional body
  - [x] **UPDATE** `apps/api/src/routes/auth/refresh.ts` — read the refresh token from the cookie first (web path, unchanged behavior); if no cookie is present, fall back to `req.body.refreshToken` (mobile path — parsed via `refreshBodySchema`). If neither is present, keep the existing `TOKEN_INVALID` error. The response still includes `refreshToken` in the JSON body (mirroring login) alongside re-setting the cookie — mobile needs the rotated token explicitly to overwrite what it has in SecureStore
  - [x] **UPDATE** `apps/api/tests/integration/routes/auth.test.ts` — add a case: refresh via `{ refreshToken }` in the request body (no cookie sent) succeeds identically to the cookie path, and rotation/reuse-rejection behavior (already tested for the cookie path) also holds for the body path
  - [x] Rebuild the `api` Docker image, confirm all 7 containers stay healthy, confirm Story 1.4's web login/refresh flow still works unmodified (regression check — the cookie path must remain byte-for-byte the same for web)

- [x] Task 2 — Install and configure Expo Router (AC: 1, 2, 3)
  - [x] Run `npx expo install expo-router react-native-safe-area-context react-native-screens expo-linking expo-constants expo-splash-screen` in `apps/mobile` — SDK 56's required peer set for file-based routing (verified against the current `docs.expo.dev/versions/v56.0.0` docs, not assumed from memory — SDK 56 removed support for importing `@react-navigation/*` directly, so no such imports anywhere in this story's code). `expo install` auto-added `"plugins": ["expo-router", "expo-splash-screen"]` to `app.json`
  - [x] **UPDATE** `apps/mobile/package.json` — change `"main"` from the current classic entry to `"expo-router/entry"`
  - [x] **UPDATE** `apps/mobile/app.json` — add `"scheme": "nexus"` (required for Expo Router deep linking); plugins already added by `expo install`
  - [x] Create `apps/mobile/babel.config.js` — `{ presets: ['babel-preset-expo'] }` (does not exist yet; Expo Router requires it explicitly, the classic entry point relied on Expo CLI defaults that don't apply once `expo-router/entry` takes over)
  - [x] Delete `apps/mobile/App.tsx` and `apps/mobile/index.ts` — both are the classic-entry scaffold from Story 1.1, fully superseded by `expo-router/entry` + `app/_layout.tsx` (deferred until Task 5 creates the replacement root layout, to avoid a window with no valid entry point)

- [x] Task 3 — Zustand stores: auth and UI state, PC URL persistence (AC: 2, 4)
  - [x] Create `apps/mobile/src/store/auth.store.ts` — Zustand store, state `{ accessToken: string | null, user: { id: string; email: string } | null }`, actions `setSession(accessToken, user)`, `clearSession()`, and an `isAuthenticated` selector. **In-memory only** — never persisted (re-acquired from the refresh token on every cold start), matching `architecture.md`'s "Access token stored in Zustand memory (not persisted — re-acquired from refresh token on app cold start)"
  - [x] Create `apps/mobile/src/store/ui.store.ts` — Zustand store, state `{ pcBaseUrl: string | null }`, action `setPcBaseUrl(url)`. Persist `pcBaseUrl` to `expo-secure-store` under key `nexus_pc_base_url` (see Dev Notes — `@react-native-async-storage/async-storage` isn't installed and this avoids adding it just for one non-secret string; `expo-secure-store` is already a dependency since Story 1.1). Load the persisted value once at store creation (async — see Dev Notes on Zustand + async hydration)
  - [x] Create `apps/mobile/src/lib/secure-store.ts` — thin wrappers `getRefreshToken()`, `setRefreshToken(token)`, `clearRefreshToken()` around `expo-secure-store`'s `getItemAsync`/`setItemAsync`/`deleteItemAsync` for the `nexus_refresh_token` key, so call sites don't repeat the key string or the SecureStore API shape

- [x] Task 4 — Axios client with request/response interceptors (AC: 5)
  - [x] Create `apps/mobile/src/api/client.ts` — Axios instance with a **dynamic** `baseURL` resolved from `ui.store.pcBaseUrl` at request time (not fixed at client-creation time — Mel can change it in Settings without restarting the app; see Dev Notes for the interceptor-based approach, since Axios's static `baseURL` config can't react to store changes). Request interceptor attaches `Authorization: Bearer <accessToken>` from `auth.store`. Response interceptor: on a 401 that isn't the refresh call itself (same infinite-loop guard pattern as Story 1.4's web client), reads the stored refresh token via `secure-store.ts`, calls `POST /auth/refresh` with `{ refreshToken }` in the body, updates both `auth.store` and SecureStore (rotated token) on success and retries the original request; on failure, clears both stores and lets the root layout's guard (Task 5) naturally redirect to login on next render
  - [x] Create `apps/mobile/src/api/auth.api.ts` — thin wrappers `login(email, password)`, `refresh(refreshToken)`, `logout()`, unwrapping the `{ data, error }` envelope (throw on `error`) — same contract shape as Story 1.4's web equivalent, adjusted for the body-based refresh call

- [x] Task 5 — Root layout: Stack.Protected auth guard and session rehydration (AC: 1, 3)
  - [x] Create `apps/mobile/app/_layout.tsx` — on mount, read the stored refresh token (`secure-store.ts`); if present, call `authApi.refresh()` and populate `auth.store` on success (clear both stores on failure); if absent, leave `auth.store` empty. Show nothing (or the native splash screen, held via `expo-splash-screen`'s `preventAutoHideAsync`/`hideAsync`) until this resolves — this is the async equivalent of Story 1.4's "await before mount" and is what makes AC1 vs. AC3 behave correctly (an empty store is AC1, a rehydrated one is AC3's success path). Render a `Stack` with **`Stack.Protected`** (the current SDK 56 recommended pattern — verified against `docs.expo.dev/router/advanced/authentication`, not the older manual-`Redirect` pattern): `<Stack.Protected guard={isAuthenticated}><Stack.Screen name="(tabs)" /></Stack.Protected>` and `<Stack.Protected guard={!isAuthenticated}><Stack.Screen name="(auth)" /></Stack.Protected>`
  - [x] Create `apps/mobile/app/(auth)/_layout.tsx` — minimal `Stack` wrapper for the `(auth)` group (just `login`, no headers needed for a single-screen group)
  - [x] Create `apps/mobile/app/(tabs)/_layout.tsx` — minimal tab layout with a single `Dashboard` tab pointing at a placeholder screen (Task 7). **Do not** build the real tab bar (Dashboard/Capture/Santé/Habitudes icons, EXPERIENCE.md's mobile IA) — that spans Epics 2, 5, 6, 8, none of which exist yet; this story only needs one real route so `Stack.Protected`'s authenticated branch has somewhere to land

- [x] Task 6 — Login screen and PC URL settings screen (AC: 2, 4)
  - [x] Create `apps/mobile/app/(auth)/login.tsx` — email + password fields, submit button. On submit: calls `authApi.login`; on success, `auth.store.setSession(...)` + `secure-store.setRefreshToken(...)`, then `router.replace('/(tabs)')` (Expo Router's `useRouter`) — though `Stack.Protected` will also react automatically once `auth.store` updates, an explicit `replace` avoids relying solely on a re-render race. On failure (`INVALID_CREDENTIALS`), show an inline error ("Identifiants invalides." — French default, no i18n wiring, same stance as Story 1.4). If `ui.store.pcBaseUrl` is `null`, show a "Configurer l'adresse de votre PC" link navigating to `/settings` (AC4). If the login response is `requiresTOTP` (Story 1.3's 2FA flow), show a generic unsupported-yet message — same disclosed scope limit as Story 1.4, no TOTP entry UI built here
  - [x] Create `apps/mobile/app/settings/index.tsx` — a single text input for `pcBaseUrl` (placeholder example: `http://192.168.1.42:3001`), a save button calling `ui.store.setPcBaseUrl(url)` (which persists to SecureStore per Task 3), and a back action. Accessible from the login screen's link (AC4) and, once authenticated, will later be reachable from the tab bar's Settings icon (Epic 8+ scope, not built now — this story's screen exists at the route but has no navigation entry point from inside `(tabs)` yet, only from `(auth)/login`)

- [x] Task 7 — Dashboard placeholder tab (AC: 1, 3 — supports the guard's authenticated branch)
  - [x] Create `apps/mobile/app/(tabs)/index.tsx` — minimal placeholder, `<View><Text>Tableau de bord</Text></View>`. Real dashboard widgets are Story 8.4 scope; this exists only so `(tabs)` has a landing route

- [x] Task 8 — Verify (AC: 1-5)
  - [x] Run `pnpm --filter @nexus/mobile typecheck` — no errors
  - [x] Run `pnpm --filter @nexus/api typecheck`, `run build`, and the full test suite — no regressions from Task 1's refresh-route change; new body-based-refresh integration test passes
  - [x] Rebuild the `api` Docker image, confirm all 7 containers stay healthy
  - [x] Confirm `expo start` boots without error and the Metro bundler resolves the new `app/` tree (no dangling references to the deleted `App.tsx`/`index.ts`) — see Completion Notes for how this evolved into a stronger check (`expo export` for both platforms) after `expo start`'s dev-server bundle endpoint proved awkward to drive from the CLI
  - [x] Attempt browser-based verification via `expo start --web` if `expo-secure-store` behaves reasonably on web — **not pursued**: this story added `"platforms": ["ios", "android"]` to `app.json` (Completion Notes explains why), which makes web verification a non-goal rather than an unresolved risk. No emulator/simulator was available in this environment either, so runtime UI verification (taps, text entry, visual confirmation) was not performed at all — see Completion Notes for the honest scope of what *was* verified

## Dev Notes

### Expo Router is genuinely new to this app — read this whole section before starting

`apps/mobile` is still the raw `create-expo-app` classic-entry scaffold from Story 1.1 (`App.tsx` + `index.ts`, no `app/` directory, `expo-router` not installed). This story installs and wires it for the first time. **`apps/mobile/AGENTS.md` explicitly warns that Expo has changed significantly and to consult the exact versioned docs (`docs.expo.dev/versions/v56.0.0/`) before writing any code** — this story's author did exactly that (not relying on older training-data patterns), and the two points below are the load-bearing findings:

1. **SDK 56 removed support for importing directly from `@react-navigation/*`.** Route to `expo-router`'s own exports (`useRouter`, `Stack`, `Stack.Protected`, `Stack.Screen`, `Link`) exclusively. Do not add `@react-navigation/native` or similar as a dependency to work around this — it's an unsupported combination in SDK 56, not a missing package.
2. **The current recommended auth-gating pattern is `Stack.Protected` with a boolean `guard` prop**, not the older pattern of manually rendering a `<Redirect>` from inside each screen. Verified against `docs.expo.dev/router/advanced/authentication`:
   ```tsx
   <Stack>
     <Stack.Protected guard={isAuthenticated}>
       <Stack.Screen name="(tabs)" />
     </Stack.Protected>
     <Stack.Protected guard={!isAuthenticated}>
       <Stack.Screen name="(auth)" />
     </Stack.Protected>
   </Stack>
   ```
   "If a user tries to navigate to a protected screen... they will be redirected to the anchor route" — this is what satisfies AC1's "navigated to `/(auth)/login`" requirement structurally, without any manual redirect logic in the login screen itself.

Install command (verified against the SDK 56 install guide, not assumed):
```
npx expo install expo-router react-native-safe-area-context react-native-screens expo-linking expo-constants expo-splash-screen
```

### Why this story needs backend changes (Task 1) — a real gap, not scope creep

Story 1.2's `POST /api/v1/auth/login` and `POST /api/v1/auth/refresh` were built web-first: the refresh token travels exclusively via an httpOnly cookie, which a browser manages automatically and which mobile has no equivalent automatic mechanism for (React Native has no built-in cookie jar comparable to a browser's; adding one, e.g. `@react-native-cookies/cookies`, would be a new dependency solving a problem SecureStore already solves more simply). AC2's literal wording — "the refresh token is saved to Expo SecureStore" — is only possible if the mobile client receives the refresh token as an explicit value in the login response, not only as an opaque cookie it cannot read. Task 1 makes the existing routes accept **both** transports: cookie (web, unchanged, already tested in Story 1.2/1.4) and request-body (mobile, new). This is the same category of prerequisite as Story 1.4's CORS addition — discovered by this story's requirements, not invented ahead of need.

### Zustand + SecureStore: async hydration pattern

Unlike Pinia (web), Zustand stores are synchronous by default, but `expo-secure-store`'s API is fully async (`getItemAsync` returns a `Promise`). `ui.store.ts`'s `pcBaseUrl` therefore starts as `null` and is populated by an async `hydrate()` call (invoked once, e.g. from `app/_layout.tsx` alongside the session-rehydration read, both awaited before the splash screen hides) rather than trying to read SecureStore synchronously at store-creation time, which the API doesn't support. Do not add a Zustand persistence middleware package for this single string value — a manual load-on-boot + save-on-change pattern (already what Task 3 describes) is simpler and avoids a new dependency for one field.

### Dynamic baseURL — why not a static Axios config

Story 1.4's web client hardcodes `baseURL` at Axios-instance-creation time because it's fixed for the life of the page (a browser tab reload re-runs `main.ts` anyway). Mobile is different: Mel can open Settings and change `pcBaseUrl` **without restarting the app**, and the existing `apiClient` instance must pick up the new value on the very next request. Use a request interceptor to set `config.baseURL = useUiStore.getState().pcBaseUrl` on every outgoing request (Zustand's vanilla `getState()` works outside React components, analogous to how Story 1.4's Dev Notes handled calling `useAuthStore()` outside Vue components) rather than baking a stale value into `axios.create()`.

### SecureStore on web — disclosed uncertainty for Task 8's verification

`expo-secure-store`'s behavior when running under `expo start --web` is not something this story's author has independently verified against SDK 56 (the fetched docs pages covered Router installation and auth patterns, not SecureStore's web fallback specifics). It has historically had inconsistent or no-op behavior on web in past SDK versions. Task 8 must **check this empirically** rather than assume either outcome, and must document plainly whichever is true rather than silently skipping the check — this directly affects whether browser-based E2E verification (the technique Story 1.4 used successfully for the web app) is viable here at all, or whether verification must instead rely on code review plus the already-proven backend contract (Task 1's integration tests).

### TOTP and full tab bar are explicitly out of scope

Same stance as Story 1.4: no TOTP entry UI for the `requiresTOTP` login response (Story 1.3's flow has no mobile client yet), and no real `(tabs)` bar beyond the one placeholder needed for the guard to have somewhere to land — Dashboard/Capture/Santé/Habitudes tabs are Epics 2, 5, 6, 8.

### Project Structure Notes

New files, under `apps/mobile/` unless noted:
```
babel.config.js
app/_layout.tsx
app/(auth)/_layout.tsx
app/(auth)/login.tsx
app/(tabs)/_layout.tsx
app/(tabs)/index.tsx
app/settings/index.tsx
src/store/auth.store.ts
src/store/ui.store.ts
src/lib/secure-store.ts
src/api/client.ts
src/api/auth.api.ts
```
Deleted: `App.tsx`, `index.ts` (superseded by `expo-router/entry`).
Modified: `package.json` (`main` field, new dependencies), `app.json` (`scheme`, `plugins`), plus the backend files listed in Task 1.

Matches architecture.md's canonical `apps/mobile/` tree (`app/` Expo Router structure, `src/store/`, `src/api/`) for the files this story touches.

### References

- [Source: epics.md#Story 1.5] — user story statement and all 5 acceptance criteria (verbatim)
- [Source: https://docs.expo.dev/versions/v56.0.0/sdk/router.md] — SDK 56 Expo Router overview, confirms no `@react-navigation/*` imports
- [Source: https://docs.expo.dev/router/installation/] — exact install command and config, fetched live for this story (not from training-data memory, per `apps/mobile/AGENTS.md`'s explicit instruction)
- [Source: https://docs.expo.dev/router/advanced/authentication/] — `Stack.Protected` pattern, fetched live
- [Source: architecture.md#Frontend Architecture — Mobile] — Zustand store shapes, SecureStore key, "access token in-memory, refresh token in SecureStore" split, network monitor (not this story), dynamic PC base URL setting
- [Source: architecture.md#Project Structure & Boundaries] — canonical `apps/mobile/app/` and `src/` tree
- [Source: _bmad-output/implementation-artifacts/1-2-auth-api-login-token-refresh-logout.md] — current (pre-Task-1) login/refresh route behavior, cookie name/options, the exact gap this story's Task 1 closes
- [Source: _bmad-output/implementation-artifacts/1-4-web-app-shell-login-page-auth-guard-design-tokens.md] — parallel web patterns this story mirrors (interceptor infinite-loop guard, session rehydration before first render, disclosed AC5-equivalent verification limitation), and its own Debug Log for prior similar gap-filling precedent

## Dev Agent Record

### Agent Model Used

claude-sonnet-5

### Debug Log References

| # | Issue | Resolution |
|---|-------|------------|
| 1 | `npx expo start --web` (and, unexpectedly, even plain `npx expo start`) failed immediately with a missing-`react-dom`/`react-native-web` error, even though this story never intended to target web | `app.json` had no explicit `"platforms"` restriction, so Expo CLI probed for web support by default. Added `"platforms": ["ios", "android"]` — this isn't just a test-unblocking hack: the PRD explicitly scopes mobile to "React Native / Expo (iOS and Android)" and never mentions web as a mobile target, so this makes the config match the actual product intent, and avoids ever having to add `react-native-web` as a real dependency for a platform NEXUS doesn't ship on |
| 2 | Every relative import across the new mobile files (`../store/auth.store.js`, etc.) was written with an explicit `.js` extension — the same pattern already established in `apps/api` and `apps/web` (both resolve fine with `tsc`'s `moduleResolution: bundler`, which strips and re-resolves the extension). Metro does **not** do this: it treats the literal `.js` as part of the basename and searches for `ui.store.js.ts`, `ui.store.js.tsx`, etc. — none of which exist — so every one of these imports failed to bundle despite `tsc --noEmit` passing cleanly (`tsc` and Metro resolve modules differently; a green typecheck does not guarantee Metro can bundle) | Removed the `.js` suffix from all relative imports in `apps/mobile` (`from '../store/auth.store'`, not `'../store/auth.store.js'`). This is a **mobile-specific convention**, different from the rest of the monorepo — noted here explicitly so a future story doesn't copy the `.js`-suffixed pattern from `apps/api`/`apps/web` into `apps/mobile` by habit |
| 3 | `POST /api/v1/auth/login`'s response only ever included `{ accessToken, user }` — mobile has no automatic cookie mechanism and AC2 requires storing the refresh token in SecureStore explicitly, which is impossible if the client never receives it as a value. Same gap on `/auth/refresh`, which read exclusively from `req.cookies` | Task 1: `login.ts` now also returns `refreshToken` in the JSON body (web ignores the extra field); `refresh.ts` now accepts `req.body.refreshToken` as a fallback when no cookie is present. Cookie path kept byte-for-byte unchanged and re-verified via the existing Story 1.2/1.4 integration tests (no regressions) |
| 4 | `client.ts`'s response interceptor initially tried to preserve `user` when updating `auth.store` after a token refresh, using a non-null assertion (`user!`) — a real (if narrow) crash risk if a 401 were ever received with no prior session established (empty store, non-null-asserted anyway) | Switched to `useAuthStore.setState({ accessToken })`, updating only the field the refresh response actually returns (mirrors Story 1.2's `/auth/refresh` contract, which never returns a `user` object) — no assertion needed, no crash path |

### Completion Notes List

All 8 tasks complete. Verification for this story is narrower in kind than Stories 1.2–1.4's, and that difference is disclosed here rather than glossed over:

- **What was verified:** `tsc --noEmit` clean for `apps/mobile` (and the whole monorepo, `pnpm -r typecheck`); `pnpm --filter @nexus/api`'s full test suite (40+ tests, including 2 new Task-1 cases) passing with no regressions; the `api` Docker image rebuilt and all 7 containers confirmed healthy; and — the strongest check available in this environment — `npx expo export --platform ios` and `--platform android` **both completed successfully**, meaning Metro's real dependency graph (1098 modules) resolved and bundled every file this story added or touched, for both real target platforms, with zero errors. This is a materially stronger signal than `tsc` alone, since Debug Log #2 shows `tsc` and Metro can disagree about whether a set of imports actually resolves.
- **What was not verified:** no emulator or physical device was available in this environment, and web support was deliberately not enabled (see Debug Log #1) — so **no screen was ever actually rendered or interacted with**. Login form submission, the PC-URL-missing link's conditional visibility, `Stack.Protected`'s redirect behavior at runtime, SecureStore reads/writes, and AC5's interceptor retry path are all implemented and code-reviewed against the fetched SDK 56 documentation, but none were exercised by tapping a button or typing text. This is a stated limitation, not a claimed pass — Mel should do a first real device/simulator run before treating this story as fully proven, the same spirit as Story 1.4's disclosed AC3 gap but broader in scope here since no browser-based stand-in was available for mobile the way Playwright was for web.
- Backend changes (Task 1) are the same category of prerequisite as Story 1.4's CORS addition — required by this story's needs, not scope creep, and fully backward compatible with the existing web cookie path.
- No TOTP entry UI, no real tab bar beyond the one placeholder, no i18n wiring — all explicitly out of scope per Dev Notes, matching Story 1.4's equivalent stance.
- `apps/mobile/AGENTS.md`'s instruction to consult live SDK 56 docs before writing code was followed at both the story-creation stage (three `docs.expo.dev` pages fetched) and reflected directly in the implementation (`Stack.Protected`, not the older `Redirect` pattern; no `@react-navigation/*` imports anywhere).

### File List

apps/api/src/routes/auth/login.ts (modified — refreshToken in JSON response)
apps/api/src/routes/auth/refresh.ts (modified — accepts body.refreshToken fallback)
apps/api/src/schemas/auth-schema.ts (modified — refreshBodySchema)
apps/api/tests/integration/routes/auth.test.ts (modified — 2 new body-based-refresh tests)
apps/mobile/package.json (modified — main field, expo-router + peer deps)
apps/mobile/app.json (modified — scheme, platforms, plugins)
apps/mobile/babel.config.js
apps/mobile/App.tsx (deleted)
apps/mobile/index.ts (deleted)
apps/mobile/app/_layout.tsx
apps/mobile/app/(auth)/_layout.tsx
apps/mobile/app/(auth)/login.tsx
apps/mobile/app/(tabs)/_layout.tsx
apps/mobile/app/(tabs)/index.tsx
apps/mobile/app/settings/index.tsx
apps/mobile/src/store/auth.store.ts
apps/mobile/src/store/ui.store.ts
apps/mobile/src/lib/secure-store.ts
apps/mobile/src/api/client.ts
apps/mobile/src/api/auth.api.ts

### Change Log

- 2026-07-17: Story 1.5 implemented — Expo Router installed and configured for SDK 56 (verified against live docs per `apps/mobile/AGENTS.md`'s instruction, not training-data memory), replacing the classic `App.tsx` entry point. Root layout uses the current `Stack.Protected` auth-gating pattern with session rehydration (silent refresh from a SecureStore-persisted refresh token) held behind the native splash screen. Zustand `auth.store` (in-memory access token) and `ui.store` (SecureStore-persisted PC base URL) added, along with an Axios client with a dynamic baseURL and a 401 → refresh → retry interceptor. Login and Settings (PC URL config) screens implemented. Backend `/auth/login` and `/auth/refresh` extended to support mobile's body-based refresh token transport alongside the existing web cookie path, with no regressions. Verified via clean typechecks, a passing backend test suite, and successful Metro bundling for both iOS and Android — no emulator/device was available to verify actual runtime UI behavior, which is disclosed as this story's verification scope limit. Status → review.
