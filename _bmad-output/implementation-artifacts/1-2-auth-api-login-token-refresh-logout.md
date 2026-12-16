---
baseline_commit: 8b66ae79c5bb79b951e2d1eef10fb170409c9588
---

# Story 1.2: Auth API — login, token refresh, logout

Status: review

## Story

As Mel,
I want to authenticate with email and password and have my session maintained silently,
so that my NEXUS data is protected and I don't have to re-login frequently.

## Acceptance Criteria

1. **Given** valid email and password in `POST /api/v1/auth/login`, **when** the request is processed, **then** `{ data: { accessToken, user: { id, email } }, error: null }` is returned, along with a `Set-Cookie` header setting an httpOnly 7-day refresh token.

2. **Given** incorrect credentials in `POST /api/v1/auth/login`, **when** the request is processed, **then** `{ data: null, error: { code: 'INVALID_CREDENTIALS', message: '...', statusCode: 401 } }` is returned.

3. **Given** a valid refresh token cookie in `POST /api/v1/auth/refresh`, **when** the request is processed, **then** a new 15-minute access token is returned, the old refresh token is rotated (invalidated in Redis, new one issued).

4. **Given** an expired or missing access token on any protected route, **when** the request is received, **then** `{ data: null, error: { code: 'TOKEN_EXPIRED', statusCode: 401 } }` is returned.

5. **Given** a valid session, when `POST /api/v1/auth/logout` is called, **then** the refresh token is deleted from Redis, the cookie is cleared, and subsequent refresh attempts return `TOKEN_INVALID`.

6. **Given** any protected route, when the Fastify `authenticate` preHandler runs, **then** `req.user.sub` contains the authenticated user's UUID.

## Tasks / Subtasks

- [x] Task 1 — App factory and core plugins (AC: 1, 3, 4, 6)
  - [x] Create `apps/api/src/lib/nexus-error.ts` — `NexusError` class (`code`, `statusCode`, `message`)
  - [x] Create `apps/api/src/types/fastify.d.ts` — module augmentation for `fastify.config`, `fastify.prisma`, `fastify.redis`, `fastify.authenticate` (see Dev Notes — required for strict-mode `tsc` to accept the decorators used below)
  - [x] Create `apps/api/src/plugins/prisma.ts` — `PrismaClient` singleton, decorated on `fastify.prisma`, closed on `onClose` hook
  - [x] Create `apps/api/src/plugins/redis.ts` — `ioredis` client, decorated on `fastify.redis`, closed on `onClose` hook
  - [x] Create `apps/api/src/plugins/error-handler.ts` — catches `NexusError` and Zod `ZodError`, formats both as the `{ data: null, error }` envelope; unhandled errors → `{ code: 'INTERNAL_ERROR', statusCode: 500 }`, logged via `fastify.log.error`, no stack trace in response body
  - [x] Create `apps/api/src/plugins/auth.ts` — registers `@fastify/jwt` twice (see Dev Notes for dual-namespace config), registers `@fastify/cookie`, decorates `fastify.authenticate` preHandler
  - [x] Create `apps/api/src/app.ts` — factory `export function buildApp(): FastifyInstance` that: calls `parseEnv()` once and `fastify.decorate('config', env)` **before** registering any other plugin (plugins below reference `fastify.config.*`); then registers plugins (prisma, redis, auth, error-handler — error-handler last so it wraps everything) and the `/api/v1` route prefix; does NOT call `.listen()`
  - [x] Rewrite `apps/api/src/main.ts` to import `buildApp`, call `.listen({ port: 3001, host: '0.0.0.0' })`; keep the existing `GET /health` route (unauthenticated, outside `/api/v1`, required by the Docker healthcheck from Story 1.1 — do not move or prefix it)

- [x] Task 2 — Password hashing and auth service (AC: 1, 2, 3, 5)
  - [x] Create `apps/api/src/lib/password.ts` — `hashPassword(plain): Promise<string>` and `verifyPassword(plain, hash): Promise<boolean>` using `node:crypto` `scrypt` (see Dev Notes — no new dependency)
  - [x] Create `apps/api/src/services/auth-service.ts`:
    - `login(email, password)` — looks up `User` by email, verifies password hash, throws `NexusError('INVALID_CREDENTIALS', 401, ...)` on any mismatch (user not found OR wrong password — same error, do not leak which one), issues access + refresh JWTs, stores refresh token hash in Redis
    - `refresh(refreshToken)` — verifies refresh JWT, compares its hash against the Redis-stored hash for that `sub`, throws `NexusError('TOKEN_INVALID', 401, ...)` on any mismatch or Redis miss, issues a new access token AND a new refresh token (rotation — overwrite the Redis entry), returns both
    - `logout(userId)` — deletes the `refresh:{userId}` Redis key
  - [x] Create `apps/api/src/services/auth-service.test.ts` — unit tests for all three functions (mock Prisma + Redis)

- [x] Task 3 — Auth routes (AC: 1, 2, 3, 5)
  - [x] Create `apps/api/src/schemas/auth-schema.ts` — `loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) })`
  - [x] Create `apps/api/src/routes/auth/index.ts` — registers sub-routes under prefix `/auth`
  - [x] Create `apps/api/src/routes/auth/login.ts` — `POST /login`, parses `loginSchema`, calls `authService.login`, sets refresh-token cookie (httpOnly, `path: /api/v1/auth`, `sameSite: 'lax'`, `maxAge` 7 days), returns `{ data: { accessToken, user: { id, email } }, error: null }`
  - [x] Create `apps/api/src/routes/auth/refresh.ts` — `POST /refresh`, reads refresh token from cookie (missing cookie → `TOKEN_INVALID`), calls `authService.refresh`, re-sets the rotated cookie, returns new access token
  - [x] Create `apps/api/src/routes/auth/logout.ts` — `POST /logout`, requires `fastify.authenticate` preHandler, calls `authService.logout(req.user.sub)`, clears the cookie (`reply.clearCookie`), returns `{ data: { loggedOut: true }, error: null }`
  - [x] Register the `/auth` router under `/api/v1` in `app.ts`

- [x] Task 4 — Protected-route guard verification (AC: 4, 6)
  - [x] In `apps/api/src/plugins/auth.ts`, implement `fastify.authenticate` as an async preHandler: calls `req.jwtVerify()` (access namespace); on failure replies `{ data: null, error: { code: 'TOKEN_EXPIRED', statusCode: 401 } }` before the error-handler plugin sees it (this specific response shape is a preHandler-level concern, not a thrown `NexusError`, because `@fastify/jwt` throws its own error class on verify failure)
  - [x] Create `apps/api/tests/integration/routes/auth.test.ts` (per architecture.md test co-location: integration tests live in `apps/api/tests/integration/`) covering: login success sets cookie + returns access token; login failure returns `INVALID_CREDENTIALS`; refresh with valid cookie rotates and returns new access token; refresh with no/invalid cookie returns `TOKEN_INVALID`; logout clears Redis entry and cookie; a minimal protected test route (registered only in the test file via `app.inject()`, guarded by `fastify.authenticate`) confirms `req.user.sub` equals the logged-in user's UUID, and confirms a missing/expired access token returns `TOKEN_EXPIRED`

- [x] Task 5 — Initial user seed script (supports AC 1, 2 testability)
  - [x] Create `infrastructure/scripts/seed.ts` — reads `NEXUS_SEED_EMAIL` / `NEXUS_SEED_PASSWORD` from the environment, hashes the password with `hashPassword`, upserts the `User` row (idempotent — safe to re-run)
  - [x] Add `NEXUS_SEED_EMAIL` and `NEXUS_SEED_PASSWORD` to `.env.example` with placeholder values and a comment explaining they are consumed only by the seed script, never read by the running API
  - [x] Add a `seed` script to `apps/api/package.json`: `"seed": "tsx ../../infrastructure/scripts/seed.ts"`
  - [x] Run the seed script locally against the running `postgres` container and confirm a `User` row exists with a valid `passwordHash`

- [x] Task 6 — Verify against running infrastructure (AC: 1-6)
  - [x] Run `pnpm --filter @nexus/api typecheck` and `pnpm --filter @nexus/api run build` — no errors
  - [x] Run the new unit + integration tests — all pass
  - [x] `docker compose up -d` (from Story 1.1) still reaches all 7 containers healthy — the `api` container's `/health` route must remain reachable and unauthenticated after the `app.ts` refactor
  - [x] Manually exercise the full cycle against the running stack: login → refresh (old cookie rejected after rotation) → logout → refresh (expect `TOKEN_INVALID`)

## Dev Notes

### Critical context from Story 1.1 — read before starting

Only `apps/api/src/main.ts` and `apps/api/src/config/env.ts` exist right now. `main.ts` is a **temporary stub** (added mid-Story-1.1 to unblock the Docker healthcheck) containing a bare `Fastify({ logger: true })` instance with only `GET /health`. It has no plugin architecture. This story replaces that stub with the real `app.ts` factory + `main.ts` entry point split described in architecture.md — **do not just add routes onto the existing stub file**, restructure it per Task 1.

The Docker healthcheck (`infrastructure/docker-compose.yml`) calls `http://127.0.0.1:3001/health` directly inside the container — keep `GET /health` unauthenticated, outside the `/api/v1` prefix, and outside the `fastify.authenticate` preHandler, or the container will stop reporting healthy.

`apps/api/prisma/schema.prisma` currently has only the `User` model (`id`, `email`, `passwordHash`, `totpSecret`, `totpEnabled`, `nutritionTargets`, `createdAt`, `updatedAt`) — exactly what this story needs, no migration required.

`apps/api/src/config/env.ts` already Zod-validates `NEXUS_JWT_SECRET`, `NEXUS_JWT_REFRESH_SECRET` (both `min(32)`), `NEXUS_REDIS_URL`, and the rest — `parseEnv()` is currently only called from the temporary `main.ts` stub; call it once at the top of the new `main.ts` (or inside `buildApp()`, before registering plugins — either is fine, but only once).

`apps/api/Dockerfile`'s runner stage copies `node_modules` (root) and `apps/api/node_modules` preserving relative nesting, and `apps/api/package.json`'s `build` script is `tsc` (not `--noEmit`) — both already fixed in Story 1.1; do not revert either.

### No self-registration endpoint

[Source: prd.md#4.8 Authentication, assumption A-4] V1 is single-user; the account is created once at setup via the seed script (Task 5), not an API endpoint. Do **not** implement `POST /api/v1/auth/register` even though it appears in the older `addendum.md` route sketch — that sketch predates the single-user assumption confirmed later in the PRD and epics.md. Story 1.2's six ACs are the authoritative scope: login, refresh, logout, and the protected-route guard only.

### TOTP is explicitly out of scope

Story 1.3 adds 2FA on top of this story's login flow (conditional `requiresTOTP` response). Story 1.2's `login()` must NOT check `User.totpEnabled` at all — every login in this story's scope issues tokens directly. Do not add any TOTP branching now; it would be dead code until 1.3 wires `User.totpSecret`.

### Password hashing — no new dependency

`apps/api/package.json` currently has no password-hashing library (no bcrypt, no argon2). Rather than adding one, use Node's built-in `node:crypto` `scrypt` (OWASP-approved KDF, zero new dependency) — consistent with the project's established pattern of preferring built-in crypto over external packages (`ARCH-3`: `crypto.randomUUID()` "never the uuid npm package"). Store the hash as `salt:hash` (both hex-encoded) in `User.passwordHash`, e.g.:

```typescript
// apps/api/src/lib/password.ts
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const scrypt = promisify(scryptCb)
const KEY_LENGTH = 64

export async function hashPassword(plain: string): Promise<string> {
  const salt = randomBytes(16).toString('hex')
  const derivedKey = (await scrypt(plain, salt, KEY_LENGTH)) as Buffer
  return `${salt}:${derivedKey.toString('hex')}`
}

export async function verifyPassword(plain: string, stored: string): Promise<boolean> {
  const [salt, hashHex] = stored.split(':')
  const derivedKey = (await scrypt(plain, salt, KEY_LENGTH)) as Buffer
  const storedKey = Buffer.from(hashHex, 'hex')
  return derivedKey.length === storedKey.length && timingSafeEqual(derivedKey, storedKey)
}
```

Use `timingSafeEqual` — never `===` — to compare hashes (prevents timing attacks).

### `@fastify/jwt` dual-namespace configuration

Access and refresh tokens use different secrets and must be verified independently. `@fastify/jwt` v8 supports this via the `namespace` option — register the plugin twice:

```typescript
// apps/api/src/plugins/auth.ts
import fastifyJwt from '@fastify/jwt'
import fastifyCookie from '@fastify/cookie'
import fp from 'fastify-plugin'

export default fp(async (fastify) => {
  await fastify.register(fastifyCookie)

  await fastify.register(fastifyJwt, {
    secret: fastify.config.NEXUS_JWT_SECRET,
    namespace: 'access',
    sign: { expiresIn: '15m' },
  })

  await fastify.register(fastifyJwt, {
    secret: fastify.config.NEXUS_JWT_REFRESH_SECRET,
    namespace: 'refresh',
    jwtVerify: 'refreshVerify',
    jwtSign: 'refreshSign',
    jwtDecode: 'refreshDecode',
    sign: { expiresIn: '7d' },
  })

  fastify.decorate('authenticate', async (req, reply) => {
    try {
      await req.jwtVerify() // default (access) namespace
    } catch {
      reply.code(401).send({ data: null, error: { code: 'TOKEN_EXPIRED', statusCode: 401 } })
    }
  })
})
```

Token payload for both: `{ sub: userId, type: 'access' | 'refresh' }` [Source: architecture.md#Authentication & Security]. Sign with `fastify.jwt.sign({ sub, type: 'access' })` and `fastify.refreshSign({ sub, type: 'refresh' })`.

### Refresh token storage and rotation

[Source: architecture.md#Authentication & Security, #Cache — Redis] Redis key `refresh:{userId}` → **hash** of the current valid refresh token (SHA-256 via `node:crypto`, not the scrypt password hasher — this is a fast equality check, not a password), TTL 7 days.

- `login`: sign refresh JWT → `SET refresh:{userId} sha256(token) EX 604800`
- `refresh`: verify incoming JWT signature/expiry first (fail → `TOKEN_INVALID`) → `GET refresh:{userId}` → compare hash (mismatch or key absent → `TOKEN_INVALID`, this also naturally rejects reuse of an already-rotated token) → sign new access + refresh JWTs → overwrite the Redis key with the new hash
- `logout`: `DEL refresh:{userId}`

This is single-session-per-user by design (one Redis key per user, not per-device) — matches the single-user V1 scope; a new login silently invalidates any previous refresh token. Do not build multi-device session tracking — out of scope.

### Cookie configuration

`reply.setCookie('nexus_refresh_token', token, { httpOnly: true, path: '/api/v1/auth', sameSite: 'lax', secure: false, maxAge: 60 * 60 * 24 * 7 })`. `secure: false` because HTTPS is not required on the LAN in V1 [Source: PRD NFR/assumption A-8]. Scope `path` to `/api/v1/auth` — the cookie is only needed by login/refresh/logout, not sent on every API request.

### Response envelope and error handling — follow exactly

[Source: architecture.md#Format Patterns, #Process Patterns] Every route returns `reply.send({ data: result, error: null })` on success. Never a bare return. Throw `NexusError(code, statusCode, message)` from services for expected failures (`INVALID_CREDENTIALS`, `TOKEN_INVALID`) — the `error-handler.ts` plugin catches it and formats the envelope. `TOKEN_EXPIRED` is the one exception: it is produced directly inside the `authenticate` preHandler (see above), not thrown as a `NexusError`, because it must fire before route-level logic runs. Zod parse errors are caught by the same error-handler plugin and formatted as `{ code: 'VALIDATION_ERROR', statusCode: 400, message: ... }` — routes must not try/catch Zod themselves.

```typescript
// apps/api/src/lib/nexus-error.ts
export class NexusError extends Error {
  constructor(public code: string, public statusCode: number, message: string) {
    super(message)
  }
}
```

### Service layer pattern — routes stay thin

[Source: architecture.md#Structure Patterns] Routes validate with Zod, call exactly one service method, return the envelope. All Prisma/Redis calls happen in `auth-service.ts`, never in route handlers.

```typescript
// apps/api/src/routes/auth/login.ts — shape to follow
fastify.post('/login', async (req, reply) => {
  const body = loginSchema.parse(req.body)
  const { accessToken, refreshToken, user } = await authService.login(fastify, body.email, body.password)
  reply.setCookie('nexus_refresh_token', refreshToken, { /* ...as above */ })
  return reply.send({ data: { accessToken, user }, error: null })
})
```

### TypeScript module augmentation for decorators — required under strict mode

`fastify.decorate('config', ...)`, `fastify.decorate('prisma', ...)`, `fastify.decorate('redis', ...)`, and `fastify.decorate('authenticate', ...)` all add properties `tsc --noEmit`/`tsc` (strict mode, already active per `tsconfig.base.json`) does not know about unless declared. Add one `apps/api/src/types/fastify.d.ts`:

```typescript
import type { PrismaClient } from '@prisma/client'
import type { Redis } from 'ioredis'
import type { Env } from '../config/env.js'

declare module 'fastify' {
  interface FastifyInstance {
    config: Env
    prisma: PrismaClient
    redis: Redis
    authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>
  }
}
```

`@fastify/jwt`'s own type augmentation already covers `req.user` (typed via the `FastifyJWT` interface it exports) — do not redeclare it; just ensure `@fastify/jwt`'s types are picked up (they are, automatically, once the package is imported anywhere in the compiled program).

### Naming and file conventions (enforced, from architecture.md)

- Files: kebab-case (`auth-service.ts`, `nexus-error.ts`) — no exceptions in `apps/api` (the Vue/RN PascalCase exception doesn't apply to this app)
- Routes: `/api/v1/` + plural/kebab nouns — auth routes are `/api/v1/auth/login`, `/api/v1/auth/refresh`, `/api/v1/auth/logout` exactly as specified in the ACs
- Error codes: `SCREAMING_SNAKE_CASE` strings — use exactly `INVALID_CREDENTIALS`, `TOKEN_EXPIRED`, `TOKEN_INVALID`, `VALIDATION_ERROR`, `INTERNAL_ERROR` (no invented variants)
- UUIDs: `crypto.randomUUID()` if any are generated manually in this story (Prisma already handles `User.id` via `@default(uuid())`, so this shouldn't come up)
- Timestamps: ISO 8601 UTC strings only — not relevant to token payloads (`sub`/`type` only) but relevant if any auth-related timestamps are logged

### Testing standards

[Source: architecture.md#Structure Patterns] Unit tests co-located with source (`auth-service.test.ts` next to `auth-service.ts`). Integration tests in `apps/api/tests/integration/routes/`. Use `vitest` (already a devDependency). Prefer Fastify's native `app.inject()` over adding `supertest` as a new dependency — `buildApp()` returns a fully-configured, unlistened instance that `inject()` can drive directly, which is exactly why `app.ts`/`main.ts` are split in Task 1.

### Out of scope — do not implement

- `@fastify/cors` / CORS configuration — no web/mobile client exists yet to make cross-origin requests; this becomes necessary and testable in Story 1.4 (web app shell), not here. Flagging so the developer isn't caught off guard when 1.4 needs it.
- TOTP/2FA (Story 1.3), rate limiting on auth routes (mentioned in architecture.md but not in this story's ACs — do not add `@fastify/rate-limit` here), any web or mobile UI (Stories 1.4/1.5)
- `POST /api/v1/auth/register` (see "No self-registration endpoint" above)

### Project Structure Notes

New files this story creates, all under `apps/api/src/` unless noted:
```
lib/nexus-error.ts
lib/password.ts
types/fastify.d.ts
plugins/prisma.ts
plugins/redis.ts
plugins/auth.ts
plugins/error-handler.ts
app.ts
schemas/auth-schema.ts
services/auth-service.ts
services/auth-service.test.ts
routes/auth/index.ts
routes/auth/login.ts
routes/auth/refresh.ts
routes/auth/logout.ts
tests/integration/routes/auth.test.ts
```
Plus `infrastructure/scripts/seed.ts` (repo-root-relative, per architecture.md's canonical structure) and `main.ts` rewritten in place (not new).

No deviation from architecture.md's canonical tree for this story's scope — `plugins/`, `routes/auth/`, `services/`, `schemas/`, `lib/` all match the directory names specified there exactly.

### References

- [Source: epics.md#Story 1.2] — user story statement and all 6 acceptance criteria (verbatim)
- [Source: epics.md#Story 1.3] — confirms TOTP is a separate, later story (do not pull forward)
- [Source: architecture.md#Authentication & Security] — JWT strategy, TOTP note, cookie/SecureStore split, security middleware
- [Source: architecture.md#API & Communication Patterns] — response envelope, error code examples
- [Source: architecture.md#Process Patterns] — three-level error handling, `NexusError` class
- [Source: architecture.md#Structure Patterns] — service layer pattern, test co-location
- [Source: architecture.md#Cache — Redis] — refresh token store key pattern and TTL
- [Source: architecture.md#Naming Patterns] — file/route/error-code conventions
- [Source: architecture.md#Project Structure & Boundaries] — canonical `apps/api/src/` tree (plugins, routes/auth, services)
- [Source: prd.md#4.8 Authentication] — FR-23, FR-24, assumption A-4 (no self-registration)
- [Source: _bmad-output/implementation-artifacts/1-1-monorepo-scaffold-docker-compose-and-shared-types.md] — current repo state, the `main.ts` stub's temporary nature, Docker healthcheck contract

## Dev Agent Record

### Agent Model Used

claude-sonnet-5

### Debug Log References

| # | Issue | Resolution |
|---|-------|------------|
| 1 | Dev Notes' illustrative `@fastify/jwt` snippet (`fastify.refreshSign`/`req.refreshVerify` decorated via `namespace: 'access'` + `namespace: 'refresh'`) didn't match the actual v8.0.1 API — verified against installed source: with a `namespace`, `sign` is decorated on **reply** and `verify`/`decode` on **request** (or, unnamespaced, `fastify.jwt.{sign,verify,decode}` work synchronously outside any request context) | Registered the access token JWT **without** a namespace (so `req.jwtVerify()` "just works" in the `authenticate` preHandler, handling `Authorization: Bearer` header extraction automatically) and the refresh token JWT **with** `namespace: 'refresh'` (no custom method-name overrides). `auth-service.ts` calls `fastify.jwt.sign/verify` and `fastify.jwt.refresh.sign/verify` directly — synchronous, usable outside route handlers, no `reply`/`req` needed for token issuance |
| 2 | Rotating the refresh token twice in rapid succession (same test, milliseconds apart) produced byte-identical JWTs — JWT `iat` has 1-second resolution, so two signatures of the same payload within the same second are identical, defeating rotation entirely | Added a `jti: randomUUID()` claim to every issued refresh token, guaranteeing uniqueness regardless of timing |
| 3 | `@prisma/client` isn't hoisted to the monorepo root (pnpm strict mode); `infrastructure/scripts/seed.ts` (per architecture.md's canonical location) can't resolve `@prisma/client` as a bare import from that directory — Node resolves bare specifiers relative to the importing *file*, not the invoking CWD | Added `apps/api/src/lib/prisma-client.ts` (a one-line `export { PrismaClient } from '@prisma/client'`) which resolves normally from inside `apps/api`; `seed.ts` imports it via a relative path instead of the bare package name |
| 4 | Docker build: `pnpm install` in the `deps` stage runs Prisma's postinstall *before* `apps/api/prisma/schema.prisma` is copied into the build context, generating an uninitialized stub client (`@prisma/client did not initialize yet`) that nothing later regenerates | Added `RUN pnpm --filter @nexus/api exec prisma generate` in the `build` stage, after `COPY apps/api ./apps/api` |
| 5 | `api` container crashed: `Error loading shared library libssl.so.1.1` — the Prisma query engine's default "native" musl target links against OpenSSL 1.1, but `node:20-alpine` now ships Alpine 3.23 with OpenSSL 3.x only | Added `binaryTargets = ["native", "linux-musl-openssl-3.0.x"]` to `schema.prisma`'s `generator client` block |
| 6 | Even with both engines generated, Prisma's runtime auto-detection still picked the OpenSSL-1.1 engine — Alpine's minimal image has no `openssl` CLI binary, which Prisma needs to reliably detect the installed OpenSSL version | Added `RUN apk add --no-cache openssl` to the `runner` stage of `apps/api/Dockerfile` |

### Completion Notes List

All 6 tasks complete, all 6 acceptance criteria verified against the real running stack (not just mocks):

- **Unit tests** (14): `password.test.ts` (scrypt hash/verify, salting, malformed-input handling) + `auth-service.test.ts` (login/refresh/logout with mocked Prisma/Redis/JWT) — all passing.
- **Integration tests** (7): `tests/integration/routes/auth.test.ts` runs `buildApp()` against the *real* Postgres + Redis containers from Story 1.1 (via `app.inject()`, no HTTP server started), seeding and tearing down its own test user. Covers every AC explicitly, including refresh-token reuse-after-rotation rejection and the protected-route guard (`TOKEN_EXPIRED` for missing/invalid access tokens, `req.user.sub` correctness for valid ones).
- **Manual end-to-end verification**: rebuilt the `api` Docker image, confirmed all 7 containers reach `healthy`, then drove the full login → refresh → logout → refresh cycle with `curl` through the real `nginx` reverse proxy — matches automated test behavior exactly.
- `pnpm --filter @nexus/api typecheck` and `run build` both clean; no regressions in `packages/types`, `apps/web`, or `apps/mobile` typechecks.
- Six real bugs found and fixed during implementation, none anticipated by the story's Dev Notes (see Debug Log) — three were JWT API/token-rotation correctness issues, three were Docker/Prisma/Alpine packaging issues invisible until this story made real use of `PrismaClient` for the first time (Story 1.1 never exercised it).
- No self-registration endpoint was implemented (by design — see Dev Notes). No TOTP logic was added (Story 1.3 scope). No `@fastify/cors` was added (Story 1.4 scope, flagged in Dev Notes).
- The initial user was seeded into the real database: `you@example.com`. `NEXUS_SEED_PASSWORD` in `.env` was auto-generated for this verification pass — **Mel should change it** to a personal password (or re-run `pnpm --filter @nexus/api run seed` after editing `.env`, which safely upserts).

### File List

apps/api/Dockerfile (modified — prisma generate step, openssl install)
apps/api/package.json (modified — test/seed scripts)
apps/api/prisma/schema.prisma (modified — binaryTargets)
apps/api/src/app.ts
apps/api/src/app.test.ts
apps/api/src/main.ts (modified — rewritten from Story 1.1 stub)
apps/api/src/lib/nexus-error.ts
apps/api/src/lib/password.ts
apps/api/src/lib/password.test.ts
apps/api/src/lib/prisma-client.ts
apps/api/src/plugins/prisma.ts
apps/api/src/plugins/redis.ts
apps/api/src/plugins/auth.ts
apps/api/src/plugins/error-handler.ts
apps/api/src/routes/auth/index.ts
apps/api/src/routes/auth/login.ts
apps/api/src/routes/auth/refresh.ts
apps/api/src/routes/auth/logout.ts
apps/api/src/routes/auth/refresh-cookie.ts
apps/api/src/schemas/auth-schema.ts
apps/api/src/services/auth-service.ts
apps/api/src/services/auth-service.test.ts
apps/api/src/types/fastify.d.ts
apps/api/tests/test-env.ts
apps/api/tests/load-real-env.ts
apps/api/tests/integration/routes/auth.test.ts
infrastructure/scripts/seed.ts
.env.example (modified — NEXUS_SEED_EMAIL/NEXUS_SEED_PASSWORD)
.env (modified — seed credentials added; not committed, local only)

### Change Log

- 2026-07-17: Story 1.2 implemented — Fastify app factory + plugin architecture (Prisma, Redis, JWT/cookie auth, centralized error handler) replacing the Story 1.1 stub; scrypt-based password hashing; auth service with access/refresh JWT issuance, hash-based refresh rotation in Redis, and revocation on logout; `/api/v1/auth/{login,refresh,logout}` routes; `authenticate` preHandler guard; initial-user seed script. Fixed 3 JWT/rotation correctness bugs and 3 Docker/Prisma/Alpine packaging bugs uncovered by this story's first real Prisma usage (see Debug Log). Verified against the real Docker Compose stack end-to-end. Status → review.
