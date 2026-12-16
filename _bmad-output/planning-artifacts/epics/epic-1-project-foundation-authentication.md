# Epic 1: Project Foundation & Authentication

Mel can log into NEXUS securely from web and mobile, with all infrastructure services running locally via Docker Compose.

## Story 1.1: Monorepo scaffold, Docker Compose, and shared types

As Mel (developer),
I want the NEXUS project structure initialized with all services running locally,
So that I can start building features on a stable, reproducible foundation.

**Acceptance Criteria:**

**Given** a fresh machine with pnpm and Docker installed,
**When** `pnpm install` is run at the repo root,
**Then** all workspace dependencies resolve without errors across `apps/api`, `apps/web`, `apps/mobile`, and `packages/types`.

**Given** the `infrastructure/docker-compose.yml` file,
**When** `docker compose up -d` is run,
**Then** all 7 containers (postgres, neo4j, redis, whisper, api, web, nginx) start and pass their health checks within 60 seconds.

**Given** the `packages/types/src/` package,
**When** any app imports from `@nexus/types`,
**Then** entity types (`Note`, `Dream`, `Habit`, etc.), `ApiResponse<T>`, `ApiError`, `SyncOperation`, and BullMQ job payload types are available without TypeScript errors.

**Given** `.env.example` at the repo root,
**When** copied to `.env` and all variables are filled,
**Then** all `NEXUS_` environment variables are documented with their purpose and example values.

**Given** the Prisma setup in `apps/api/prisma/schema.prisma`,
**When** `prisma migrate dev --name init` is run,
**Then** the PostgreSQL database is created with the `User` table and migration succeeds.

**Given** the shared `tsconfig.base.json` at the repo root,
**When** any app's `tsconfig.json` extends it,
**Then** TypeScript strict mode is enabled and `paths` for `@nexus/types` resolve correctly.

---

## Story 1.2: Auth API — login, token refresh, logout

As Mel,
I want to authenticate with email and password and have my session maintained silently,
So that my NEXUS data is protected and I don't have to re-login frequently.

**Acceptance Criteria:**

**Given** valid email and password in `POST /api/v1/auth/login`,
**When** the request is processed,
**Then** `{ data: { accessToken, user: { id, email } }, error: null }` is returned, along with a `Set-Cookie` header setting an httpOnly 7-day refresh token.

**Given** incorrect credentials in `POST /api/v1/auth/login`,
**When** the request is processed,
**Then** `{ data: null, error: { code: 'INVALID_CREDENTIALS', message: '...', statusCode: 401 } }` is returned.

**Given** a valid refresh token cookie in `POST /api/v1/auth/refresh`,
**When** the request is processed,
**Then** a new 15-minute access token is returned, the old refresh token is rotated (invalidated in Redis, new one issued).

**Given** an expired or missing access token on any protected route,
**When** the request is received,
**Then** `{ data: null, error: { code: 'TOKEN_EXPIRED', statusCode: 401 } }` is returned.

**Given** a valid session, when `POST /api/v1/auth/logout` is called,
**Then** the refresh token is deleted from Redis, the cookie is cleared, and subsequent refresh attempts return `TOKEN_INVALID`.

**Given** any protected route, when the Fastify `authenticate` preHandler runs,
**Then** `req.user.sub` contains the authenticated user's UUID.

---

## Story 1.3: TOTP 2FA setup and verification

As Mel,
I want to optionally enable TOTP two-factor authentication,
So that my NEXUS data is protected even if my password is compromised.

**Acceptance Criteria:**

**Given** Mel is authenticated, when `POST /api/v1/auth/2fa/setup` is called,
**Then** `{ data: { qrCodeUrl, secret }, error: null }` is returned and the TOTP secret is stored encrypted in `User.totpSecret`.

**Given** a valid TOTP code from an authenticator app, when `POST /api/v1/auth/2fa/verify` is called,
**Then** 2FA is enabled on the account and `{ data: { enabled: true }, error: null }` is returned.

**Given** an incorrect TOTP code, when `POST /api/v1/auth/2fa/verify` is called,
**Then** `{ data: null, error: { code: 'INVALID_TOTP', statusCode: 401 } }` is returned.

**Given** 2FA is enabled, when `POST /api/v1/auth/login` is called with valid credentials,
**Then** `{ data: { requiresTOTP: true }, error: null }` is returned (no token yet), and a subsequent `POST /api/v1/auth/2fa/verify` with valid TOTP code issues the tokens.

**Given** 2FA is enabled, when it is disabled from settings via a dedicated endpoint,
**Then** `User.totpSecret` is cleared and subsequent logins no longer require TOTP.

---

## Story 1.4: Web app shell — login page, auth guard, design tokens

As Mel,
I want a login page and persistent session on the web app with all design tokens wired up,
So that I can access NEXUS securely and the visual foundation is ready for all subsequent UI stories.

**Acceptance Criteria:**

**Given** the web app is loaded and Mel is not authenticated,
**When** any route is visited,
**Then** the Vue Router navigation guard redirects to `/login`.

**Given** the login page, when valid credentials are submitted,
**Then** the access token is stored in Pinia `auth.store`, the refresh token cookie is set, and Mel is redirected to `/` (Dashboard).

**Given** any protected API call returns 401, when the Axios response interceptor fires,
**Then** a silent `POST /api/v1/auth/refresh` is attempted; if successful, the original request is retried; if the refresh also fails, Mel is redirected to `/login`.

**Given** the `tailwind.config.ts`,
**When** any component uses `bg-surface-raised`, `text-ink-primary`, `bg-cat-notes`, `border-border-hairline`, or `bg-accent` CSS classes,
**Then** they resolve to the correct DESIGN.md color values (e.g., `#FFFFFF`, `#111111`, `#4F7FFA`).

**Given** the left sidebar (`AppSidebar.vue`), when Mel is authenticated and the view is ≥768px,
**Then** the sidebar is displayed with grouped navigation: Home, Capture, Track, Organise, Settings.

**Given** screen width < 768px, when the sidebar renders,
**Then** it collapses to an icon-only rail.

---

## Story 1.5: Mobile app shell — login screen, token storage, PC URL config

As Mel,
I want a login screen on my mobile app with persistent authentication and a way to configure my PC's IP address,
So that the mobile app connects to my NEXUS PC server and maintains my session without re-login.

**Acceptance Criteria:**

**Given** the mobile app is launched cold with no stored refresh token,
**When** the root layout `_layout.tsx` evaluates auth state,
**Then** the user is navigated to `/(auth)/login`.

**Given** valid credentials are submitted on the login screen,
**When** the response contains an access token and refresh token,
**Then** the access token is stored in Zustand `auth.store` (in-memory), the refresh token is saved to Expo SecureStore under key `nexus_refresh_token`, and the user is navigated to the `(tabs)` layout.

**Given** the app cold-starts with a stored refresh token,
**When** the app initialises,
**Then** `POST /api/v1/auth/refresh` is called silently; on success, the new access token is stored and the user enters the main tab layout; on failure, the user is shown the login screen.

**Given** no PC base URL is configured, when the login screen is shown,
**Then** a "Configure your PC address" link is visible that navigates to `settings/index.tsx` where `pcBaseUrl` can be entered and saved to Zustand `ui.store`.

**Given** a 401 Axios response, when the interceptor fires and refresh succeeds,
**Then** the original request is retried with the new access token without user interruption.

---
