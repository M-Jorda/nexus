---
baseline_commit: 8b66ae79c5bb79b951e2d1eef10fb170409c9588
---

# Story 1.3: TOTP 2FA setup and verification

Status: review

## Story

As Mel,
I want to optionally enable TOTP two-factor authentication,
so that my NEXUS data is protected even if my password is compromised.

## Acceptance Criteria

1. **Given** Mel is authenticated, when `POST /api/v1/auth/2fa/setup` is called, **then** `{ data: { qrCodeUrl, secret }, error: null }` is returned and the TOTP secret is stored encrypted in `User.totpSecret`.

2. **Given** a valid TOTP code from an authenticator app, when `POST /api/v1/auth/2fa/verify` is called, **then** 2FA is enabled on the account and `{ data: { enabled: true }, error: null }` is returned.

3. **Given** an incorrect TOTP code, when `POST /api/v1/auth/2fa/verify` is called, **then** `{ data: null, error: { code: 'INVALID_TOTP', statusCode: 401 } }` is returned.

4. **Given** 2FA is enabled, when `POST /api/v1/auth/login` is called with valid credentials, **then** `{ data: { requiresTOTP: true }, error: null }` is returned (no token yet), and a subsequent `POST /api/v1/auth/2fa/verify` with valid TOTP code issues the tokens.

5. **Given** 2FA is enabled, when it is disabled from settings via a dedicated endpoint, **then** `User.totpSecret` is cleared and subsequent logins no longer require TOTP.

## Tasks / Subtasks

- [x] Task 1 — Dependencies, env validation, and TOTP secret encryption (AC: 1)
  - [x] Add `@types/speakeasy` and `@types/qrcode` as devDependencies to `apps/api/package.json` — `speakeasy` and `qrcode` are already runtime dependencies (added in Story 1.1) but ship no types; strict-mode `tsc` will not compile without these. This is not a new architectural choice, just type coverage for already-approved libraries.
  - [x] Tighten `apps/api/src/config/env.ts`: change `NEXUS_TOTP_ENCRYPTION_KEY: z.string()` to `z.string().length(64)` (64 hex chars = 32 raw bytes, required by AES-256-GCM) — UPDATE, do not touch any other field
  - [x] Create `apps/api/src/lib/totp-crypto.ts` — `encryptTotpSecret(plain: string): string` and `decryptTotpSecret(stored: string): string` using `node:crypto` AES-256-GCM (see Dev Notes for exact implementation — no new dependency, consistent with `lib/password.ts`'s existing scrypt-native-crypto pattern)
  - [x] Create `apps/api/src/lib/totp-crypto.test.ts` — round-trip encrypt/decrypt, and confirm tampering (flipped byte in stored ciphertext) throws rather than silently returning wrong data (GCM's authentication tag must catch this)

- [x] Task 2 — Auth service: TOTP setup, verify, disable, and login integration (AC: 1, 2, 3, 4, 5)
  - [x] **UPDATE** `apps/api/src/services/auth-service.ts` — `login()` currently always issues a token pair (see Dev Notes: current behavior). Change its return type to a union: if `user.totpEnabled`, do NOT issue tokens — instead issue a short-lived TOTP challenge token and return `{ requiresTOTP: true, challengeToken }`; otherwise behave exactly as today
  - [x] Add `setupTotp(fastify, userId)` to `auth-service.ts` — generates a TOTP secret (`speakeasy.generateSecret`), encrypts it with `encryptTotpSecret`, stores it in `User.totpSecret` (does **not** set `totpEnabled` yet — that only happens on first successful verify), generates a QR code data URL from the `otpauth_url` (via `qrcode`), returns `{ qrCodeUrl, secret }` (the **plaintext** base32 secret, returned once so Mel can enter it manually if he can't scan). Looks up the user's email internally (not passed in — avoids a redundant fetch at the call site)
  - [x] Add `verifyTotp(fastify, userId, code)` to `auth-service.ts` — decrypts `User.totpSecret`, verifies `code` with `speakeasy.totp.verify` (`window: 1` to tolerate clock drift), throws `NexusError('INVALID_TOTP', 401, ...)` on mismatch; on success, if `totpEnabled` was false, sets it to true (this is the "enable" path, AC2) — returns nothing else, the route decides the response shape per context (see Task 3)
  - [x] Add `disableTotp(fastify, userId)` to `auth-service.ts` — clears `User.totpSecret` to `null` and `totpEnabled` to `false`
  - [x] Add `verifyLoginTotp(fastify, code, challengeToken)` to `auth-service.ts` — verifies the challenge token (see Dev Notes for its shape/verification), verifies the TOTP code against that user's decrypted secret, and on success issues the real token pair exactly like a normal `login()` success (reuses `issueTokenPair`)
  - [x] **UPDATE** `apps/api/src/services/auth-service.test.ts` — add unit tests for the new `login()` branch (2FA-enabled user gets `requiresTOTP` + `challengeToken`, no tokens) and for `setupTotp`/`verifyTotp`/`disableTotp`/`verifyLoginTotp` (mock Prisma/Redis/JWT as the existing tests do)

- [x] Task 3 — Auth routes: setup, verify (dual-context), disable (AC: 1, 2, 3, 4, 5)
  - [x] **UPDATE** `apps/api/src/schemas/auth-schema.ts` — add `verifyTotpSchema = z.object({ code: z.string().length(6), challengeToken: z.string().optional() })` (setup takes no body, no schema needed for it)
  - [x] Create `apps/api/src/routes/auth/2fa/setup.ts` — `POST /2fa/setup`, preHandler `fastify.authenticate` (requires a real access token — see Task 4's security fix, this route must reject a `challengeToken` used as if it were an access token), calls `authService.setupTotp(fastify, req.user.sub)`, returns `{ data: { qrCodeUrl, secret }, error: null }`
  - [x] Create `apps/api/src/routes/auth/2fa/verify.ts` — `POST /2fa/verify`, **no `fastify.authenticate` preHandler** (this route must work in the login-completion context where no access token exists yet — see Dev Notes "Dual-context /2fa/verify"). Handler logic: parse `verifyTotpSchema`; if `challengeToken` present → call `authService.verifyLoginTotp(fastify, body.code, body.challengeToken)`, set the refresh cookie, return `{ data: { accessToken, user }, error: null }` (same shape as `POST /auth/login` success); if absent → manually verify the caller's access token via `req.jwtVerify()` (catch failure → `TOKEN_EXPIRED`, same shape `plugins/auth.ts` produces) and confirm `req.user.type === 'access'`, then call `authService.verifyTotp(fastify, req.user.sub, body.code)`, return `{ data: { enabled: true }, error: null }`
  - [x] Create `apps/api/src/routes/auth/2fa/disable.ts` — `POST /2fa/disable`, preHandler `fastify.authenticate`, calls `authService.disableTotp(fastify, req.user.sub)`, returns `{ data: { enabled: false }, error: null }`. (Route name/method is not literally specified in epics.md AC5 — chosen here for consistency with `/2fa/setup` and `/2fa/verify`; no re-entry of password or TOTP code is required, matching the AC's minimal wording — flag this as a V1.5 hardening candidate, not a gap to fill now)
  - [x] Create `apps/api/src/routes/auth/2fa/index.ts` — registers `setup.ts`, `verify.ts`, `disable.ts` under prefix `/2fa`
  - [x] **UPDATE** `apps/api/src/routes/auth/index.ts` — register the new `/2fa` sub-router (prefix becomes `/auth/2fa/...` when combined with the existing `/auth` prefix from `app.ts`)
  - [x] **UPDATE** `apps/api/src/routes/auth/login.ts` — `authService.login()` now returns a union type; if the result has `requiresTOTP`, return `{ data: { requiresTOTP: true, challengeToken }, error: null }` and do **not** set the refresh cookie (no session yet); otherwise behave exactly as today (set cookie, return `accessToken` + `user`)

- [x] Task 4 — Security fix: reject challenge tokens on protected routes (AC: 1, 4)
  - [x] **UPDATE** `apps/api/src/plugins/auth.ts` — `authenticate` currently only checks JWT signature validity via `req.jwtVerify()`, not the token's `type` claim. Since the new TOTP challenge token is signed with the **same** access-token secret/namespace (see Dev Notes), a challenge token would otherwise pass `authenticate` and be usable as a real access token on any protected route — a real privilege-escalation gap. After `req.jwtVerify()` succeeds, also assert `req.user.type === 'access'`; treat a mismatch identically to a verification failure (`TOKEN_EXPIRED`, 401)
  - [x] **UPDATE** `apps/api/src/types/fastify.d.ts` — widen `FastifyJWT.payload.type` from `'access' | 'refresh'` to `'access' | 'refresh' | 'totp_challenge'`
  - [x] Add a regression test to `tests/integration/routes/auth.test.ts` (or the new 2FA integration test, Task 5): a `totp_challenge` token must be rejected by a protected route (reuse the existing `/test-protected` route) with `TOKEN_EXPIRED`

- [x] Task 5 — Integration tests covering the full 2FA lifecycle (AC: 1-5)
  - [x] Create `apps/api/tests/integration/routes/auth-2fa.test.ts` against the real Postgres + Redis (same pattern as `auth.test.ts`): seed a dedicated test user; setup TOTP (assert `qrCodeUrl` starts with `data:image/png;base64,` and `secret` is a valid base32 string); verify with a code generated from the returned secret via `speakeasy.totp({ secret, encoding: 'base32' })` (this is legitimate test usage, not production code) → assert `enabled: true` and `User.totpEnabled` is now `true` in the database; verify with a wrong code → `INVALID_TOTP`; log in with password only → `requiresTOTP: true` + `challengeToken`, no access token, no refresh cookie set; complete login via `/2fa/verify` with the challenge token + a fresh valid code → real tokens issued, refresh cookie set; disable 2FA → subsequent login with password only issues tokens directly again (no more `requiresTOTP`)

- [x] Task 6 — Verify against running infrastructure (AC: 1-5)
  - [x] Run `pnpm --filter @nexus/api typecheck` and `pnpm --filter @nexus/api run build` — no errors
  - [x] Run the full unit + integration test suite — all pass, including Story 1.2's existing auth tests (no regressions)
  - [x] Rebuild the `api` Docker image and confirm all 7 containers stay healthy (`Dockerfile`/`docker-compose.yml` untouched by this story, as expected — confirmed rather than assumed)
  - [x] Manually exercise the full cycle against the running stack with `curl`: setup 2FA for the seeded user (Story 1.2's `NEXUS_SEED_EMAIL`) → verify with a code computed from the real secret → confirm login now requires TOTP → complete a full login+2FA cycle → disable 2FA → confirm login no longer requires TOTP

## Dev Notes

### Critical context from Story 1.2 — files this story modifies, not creates

Story 1.2 already built the full auth plumbing this story extends. Read these before starting — this story is almost entirely **UPDATE**, not **NEW**:

- `apps/api/src/services/auth-service.ts` — `login(fastify, email, password)` currently **always** returns `{ accessToken, refreshToken, user }` after password verification. This story makes that conditional on `user.totpEnabled`. `issueTokenPair(fastify, userId)` (private helper) already does exactly the token issuance + Redis storage this story's login-completion path needs — reuse it, do not duplicate it.
- `apps/api/src/routes/auth/login.ts` — currently destructures `{ accessToken, refreshToken, user }` unconditionally and always sets the cookie. Must branch on the new union return type.
- `apps/api/src/plugins/auth.ts` — registers access JWT **without a namespace** (`fastify.jwt.sign/verify`) and refresh JWT **with `namespace: 'refresh'`** (`fastify.jwt.refresh.sign/verify`). The `authenticate` preHandler calls `req.jwtVerify()` (default/access namespace). This story's TOTP challenge token reuses the **access** namespace signer (see below) — it is a real, validly-signed JWT under the access secret, which is exactly why Task 4's `type` check is mandatory, not optional hardening.
- `apps/api/src/types/fastify.d.ts` — `FastifyJWT.payload` is currently `{ sub: string; type: 'access' | 'refresh'; jti?: string }`.
- `User.totpSecret` and `User.totpEnabled` already exist in `apps/api/prisma/schema.prisma` (added in Story 1.1, unused until now) — no migration needed.
- `apps/api/prisma/migrations/20260717082050_init` already ran; the seeded user from Story 1.2 (`NEXUS_SEED_EMAIL` in `.env`) is available for manual verification in Task 6.

### Dual-context `POST /api/v1/auth/2fa/verify` — read this before writing the route

epics.md's AC2 and AC4 both reference the *same* route name and method (`POST /api/v1/auth/2fa/verify`) for two different situations:

- **AC2 (enable-2FA context):** Mel is already fully logged in (has a valid access token) and is turning 2FA on for the first time. `POST /2fa/setup` was just called; now he enters the code from his authenticator app to confirm and enable it.
- **AC4 (login-completion context):** Mel is logging in fresh; 2FA is *already* enabled; `POST /auth/login` returned `requiresTOTP: true` with **no token** because password auth alone is insufficient. He now enters his TOTP code to finish logging in.

These two contexts cannot both require `fastify.authenticate`, because in the AC4 case no access token exists yet — that's the entire point of the flow. But the route also cannot require *no* auth at all, or anyone could brute-force TOTP codes against an arbitrary `userId` with nothing but a guess. The mechanism that closes this gap: `login()` issues a short-lived **TOTP challenge token** (a JWT, signed with the access secret via `fastify.jwt.sign`, payload `{ sub: userId, type: 'totp_challenge' }`, `expiresIn: '5m'` override) instead of real tokens, and returns it in the response body alongside `requiresTOTP: true`. The client sends this challenge token back in the `/2fa/verify` request body (`challengeToken` field) to prove it's continuing *that specific* login attempt for *that specific* user.

`/2fa/verify`'s handler therefore does its own auth branching instead of using a `preHandler`:

```typescript
// apps/api/src/routes/auth/2fa/verify.ts — shape to follow
fastify.post('/verify', async (req, reply) => {
  const body = verifyTotpSchema.parse(req.body)

  if (body.challengeToken) {
    // AC4: login completion — no access token exists yet
    const { accessToken, refreshToken, user } = await authService.verifyLoginTotp(fastify, body.code, body.challengeToken)
    reply.setCookie(REFRESH_COOKIE_NAME, refreshToken, REFRESH_COOKIE_OPTIONS)
    return reply.send({ data: { accessToken, user }, error: null })
  }

  // AC2: enabling 2FA — must already be logged in
  try {
    await req.jwtVerify()
  } catch {
    return reply.code(401).send({ data: null, error: { code: 'TOKEN_EXPIRED', statusCode: 401, message: 'Access token is missing or expired' } })
  }
  if (req.user.type !== 'access') {
    return reply.code(401).send({ data: null, error: { code: 'TOKEN_EXPIRED', statusCode: 401, message: 'Access token is missing or expired' } })
  }

  await authService.verifyTotp(fastify, req.user.sub, body.code)
  return reply.send({ data: { enabled: true }, error: null })
})
```

`authService.verifyLoginTotp` must itself verify the challenge token (`fastify.jwt.verify(challengeToken)`, check `type === 'totp_challenge'`, catch failure → `NexusError('TOKEN_INVALID', 401, ...)`) before checking the TOTP code — do not trust the `sub` embedded in an unverified token.

### AES-256-GCM for `User.totpSecret` — exact implementation

[Source: architecture.md#Authentication & Security] "Secret stored encrypted in `User.totpSecret` (AES-256-GCM, key = `NEXUS_TOTP_ENCRYPTION_KEY`)". `NEXUS_TOTP_ENCRYPTION_KEY` is a 64-char hex string (32 raw bytes) per `.env.example`'s existing comment ("Generate with: `openssl rand -hex 32`"). GCM requires storing the IV and auth tag alongside the ciphertext to decrypt later — `User.totpSecret` is a single `String` column, so serialize as `iv:authTag:ciphertext` (hex, colon-separated), mirroring the `salt:hash` format already used in `lib/password.ts`:

```typescript
// apps/api/src/lib/totp-crypto.ts
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

function getKey(fastify: { config: { NEXUS_TOTP_ENCRYPTION_KEY: string } }): Buffer {
  return Buffer.from(fastify.config.NEXUS_TOTP_ENCRYPTION_KEY, 'hex')
}

export function encryptTotpSecret(key: Buffer, plain: string): string {
  const iv = randomBytes(12) // GCM standard IV length
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${ciphertext.toString('hex')}`
}

export function decryptTotpSecret(key: Buffer, stored: string): string {
  const [ivHex, authTagHex, ciphertextHex] = stored.split(':')
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'))
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'))
  const plain = Buffer.concat([decipher.update(Buffer.from(ciphertextHex, 'hex')), decipher.final()])
  return plain.toString('utf8')
}
```

`decipher.final()` throws if the auth tag doesn't match (tampered or corrupted ciphertext) — this is GCM's built-in integrity check, exactly what Task 1's tamper test exercises. Pass the raw key `Buffer` in, don't re-derive it from `fastify.config` inside every call — call `Buffer.from(fastify.config.NEXUS_TOTP_ENCRYPTION_KEY, 'hex')` once at the call site in `auth-service.ts`.

### `speakeasy` v2.0.0 — exact API (no types shipped, see Task 1)

```typescript
import speakeasy from 'speakeasy'

// Setup: generate a new secret
const secret = speakeasy.generateSecret({ length: 20, name: `NEXUS (${email})`, issuer: 'NEXUS' })
// secret.base32   — plaintext base32 secret, returned to the client once (AC1's `secret` field)
// secret.otpauth_url — otpauth:// URI, feed this to `qrcode` below

// Verify: check a 6-digit code against a base32 secret
const isValid = speakeasy.totp.verify({ secret: base32Secret, encoding: 'base32', token: code, window: 1 })
// `window: 1` tolerates ±1 time-step (±30s) of clock drift — do not omit this or legitimate codes near a
// 30s boundary will be rejected
```

### `qrcode` v1.5.4 — exact API (no types shipped, see Task 1)

```typescript
import QRCode from 'qrcode'

const qrCodeUrl = await QRCode.toDataURL(secret.otpauth_url)
// Returns a data:image/png;base64,... string — this is AC1's `qrCodeUrl` field directly, no further processing
```

### Response envelope and error codes — follow exactly, matches Story 1.2's established pattern

New error code this story introduces: `INVALID_TOTP` (401) — `SCREAMING_SNAKE_CASE`, thrown as `NexusError('INVALID_TOTP', 401, '...')` from `verifyTotp`/`verifyLoginTotp`, caught by the existing `error-handler.ts` plugin (no changes needed there). Reuses `TOKEN_INVALID` (401) for a missing/invalid/expired challenge token, and `TOKEN_EXPIRED` (401, via the manual `req.jwtVerify()` + `type` check shown above) for the enable-2FA context's access token check — both codes already exist from Story 1.2, do not invent variants.

### Testing standards

Same as Story 1.2: `vitest`, unit tests co-located (`totp-crypto.test.ts` next to `totp-crypto.ts`), integration tests in `apps/api/tests/integration/routes/`, using `app.inject()` against the real Postgres + Redis containers (`tests/load-real-env.ts` already handles loading real `.env` values — reuse it, don't duplicate). Using `speakeasy.totp(...)` (the code-generation function, not `.verify`) inside a test to produce a valid code from a known secret is legitimate test setup, not a shortcut around the feature.

### Out of scope — do not implement

- Re-entering password or a currently-valid TOTP code to disable 2FA (AC5's wording is minimal; noted as a possible V1.5 hardening item in Task 3, not built now)
- Backup/recovery codes for lost authenticator devices — not in any AC, not in architecture.md
- Rate limiting on `/2fa/verify` (brute-force protection) — architecture.md mentions `@fastify/rate-limit` generally but it was already flagged out-of-scope in Story 1.2 and remains so here; no story has introduced it yet
- Any web or mobile UI for 2FA setup/entry — Stories 1.4/1.5 scope

### Project Structure Notes

New files, all under `apps/api/src/` unless noted:
```
lib/totp-crypto.ts
lib/totp-crypto.test.ts
routes/auth/2fa/index.ts
routes/auth/2fa/setup.ts
routes/auth/2fa/verify.ts
routes/auth/2fa/disable.ts
```
Plus `apps/api/tests/integration/routes/auth-2fa.test.ts`.

Modified (not new — see "Critical context from Story 1.2" above):
```
services/auth-service.ts
services/auth-service.test.ts
routes/auth/login.ts
routes/auth/index.ts
plugins/auth.ts
types/fastify.d.ts
schemas/auth-schema.ts
config/env.ts
package.json (devDependencies: @types/speakeasy, @types/qrcode)
```

`routes/auth/2fa/` nested under `routes/auth/` matches architecture.md's `routes/auth/totp-setup.ts` / `totp-verify.ts` naming intent (flat files) closely enough in spirit — grouping under a `2fa/` sub-directory with its own `index.ts` (prefix `/2fa`) is a small, justified deviation to keep three related routes (setup/verify/disable) organized the same way `routes/auth/index.ts` itself groups login/refresh/logout, rather than flattening six files into one directory.

### References

- [Source: epics.md#Story 1.3] — user story statement and all 5 acceptance criteria (verbatim)
- [Source: epics.md#Story 1.2] — confirms login's current unconditional token issuance, which this story makes conditional
- [Source: architecture.md#Authentication & Security] — TOTP library choice (speakeasy + qrcode), AES-256-GCM encryption requirement, `NEXUS_TOTP_ENCRYPTION_KEY` usage
- [Source: architecture.md#Naming Patterns] — error code and route naming conventions
- [Source: prd.md#4.8 Authentication] — FR-24, TOTP consequences ("2FA can be enabled and disabled from account settings", "Login with 2FA enabled requires the TOTP code after password validation")
- [Source: _bmad-output/implementation-artifacts/1-2-auth-api-login-token-refresh-logout.md] — current state of every file this story modifies; the `@fastify/jwt` dual-namespace setup and its Debug Log entries (esp. #1 and #2, directly relevant to how the challenge token must be issued)

## Dev Agent Record

### Agent Model Used

claude-sonnet-5

### Debug Log References

| # | Issue | Resolution |
|---|-------|------------|
| 1 | `setupTotp`'s draft signature took `(fastify, userId, email)`, but the route only has `req.user.sub` (the JWT payload carries no email) — an early draft accidentally passed `req.user.sub` as both `userId` and `email` | Changed `setupTotp` to take only `userId` and look up the user's email internally via `fastify.prisma.user.findUniqueOrThrow` — one extra query, but avoids a wrong/duplicated argument at every call site |
| 2 | `speakeasy`'s `generateSecret()` types the `otpauth_url` field as optional (`string \| undefined`) unless the call site passes `otpauth_url: true`, which selects a differently-typed overload (`GeneratedSecretWithOtpAuthUrl`, `otpauth_url: string`) — verified against `@types/speakeasy`'s source rather than guessing | Passed `otpauth_url: true` explicitly in `setupTotp`'s `generateSecret()` call, avoiding a non-null assertion |
| 3 | Test env: tightening `NEXUS_TOTP_ENCRYPTION_KEY`'s Zod validation to `.length(64)` broke `tests/test-env.ts`'s dummy value (`'test-totp-key'`, far short of 64 hex chars) — caught immediately by the existing test suite | Replaced with a real 64-char hex string (verified via `python3 -c "print(len(...))"` rather than manual counting, after miscounting by hand once) |

### Completion Notes List

All 6 tasks complete, all 5 acceptance criteria verified against the real running stack (unit tests with mocks, integration tests against real Postgres/Redis, and manual `curl` end-to-end with an independently-computed TOTP code):

- **Unit tests** (32 total, 18 in `auth-service.test.ts` alone): cover `login()`'s new conditional branch, `setupTotp`, `verifyTotp` (including "not set up yet" and wrong-code cases), `disableTotp`, and `verifyLoginTotp` (including wrong challenge-token type and expired/invalid challenge token) — all mocked (Prisma/Redis/JWT), same pattern as Story 1.2.
- **`totp-crypto.test.ts`** (4 tests): round-trip, random-IV uniqueness, and — importantly — a genuine tamper test that flips a ciphertext byte and confirms GCM's built-in auth tag rejects it rather than silently decrypting to garbage.
- **Integration tests** (8 + 4 = 12, across `auth.test.ts` and the new `auth-2fa.test.ts`): full lifecycle against real Postgres + Redis — setup → verify-wrong-code → verify-correct-code (enables 2FA, confirmed in the DB) → login-now-requires-TOTP → complete-login-via-challenge-token (real tokens + cookie issued) → disable → login-direct-again. Plus the Task 4 security regression test.
- **Manual verification**: rebuilt the Docker image, confirmed all 7 containers stayed healthy, then drove the entire cycle with `curl` against the seeded user from Story 1.2 — using a from-scratch RFC 6238 TOTP implementation in raw Python (not this project's code, not `speakeasy`) to compute codes, as an independent cross-check that the stored secret and QR/otpauth URL are standards-compliant and would work with a real authenticator app.
- A real privilege-escalation gap was found and fixed during implementation, not anticipated in the original story draft in this form: the TOTP challenge token, being signed with the same secret/namespace as real access tokens, would have been usable as a full access token on any protected route without the `type` claim check added to `plugins/auth.ts` (Task 4). Covered by both an integration test and (implicitly) by every 2FA lifecycle test that relies on the login-completion path being correctly gated.
- `pnpm -r typecheck` clean across all 4 workspace projects (`packages/types`, `apps/api`, `apps/web`, `apps/mobile`) — the `env.ts` and `types/fastify.d.ts` changes are `apps/api`-local and did not ripple elsewhere.
- No self-registration, no rate limiting, no CORS, no web/mobile UI — all explicitly out of scope per Dev Notes, none implemented.
- The `/2fa/disable` route name/method was not literally specified in epics.md AC5; chosen for consistency with `/2fa/setup` and `/2fa/verify`. No re-verification (password or TOTP) is required to disable, matching the AC's minimal wording — flagged as a V1.5 hardening candidate, not built now.

### File List

apps/api/package.json (modified — @types/speakeasy, @types/qrcode devDependencies)
apps/api/src/config/env.ts (modified — NEXUS_TOTP_ENCRYPTION_KEY strict length validation, stale comment removed)
apps/api/src/lib/totp-crypto.ts
apps/api/src/lib/totp-crypto.test.ts
apps/api/src/services/auth-service.ts (modified — conditional login(), setupTotp, verifyTotp, disableTotp, verifyLoginTotp)
apps/api/src/services/auth-service.test.ts (modified — new 2FA test cases, richer fake-Fastify mock)
apps/api/src/schemas/auth-schema.ts (modified — verifyTotpSchema)
apps/api/src/routes/auth/2fa/index.ts
apps/api/src/routes/auth/2fa/setup.ts
apps/api/src/routes/auth/2fa/verify.ts
apps/api/src/routes/auth/2fa/disable.ts
apps/api/src/routes/auth/index.ts (modified — registers /2fa sub-router)
apps/api/src/routes/auth/login.ts (modified — branches on login()'s union return type)
apps/api/src/plugins/auth.ts (modified — authenticate now rejects non-'access' token types)
apps/api/src/types/fastify.d.ts (modified — payload.type widened to include 'totp_challenge')
apps/api/tests/test-env.ts (modified — valid 64-char hex TOTP key)
apps/api/tests/integration/routes/auth.test.ts (modified — added Task 4 security regression test)
apps/api/tests/integration/routes/auth-2fa.test.ts

### Change Log

- 2026-07-17: Story 1.3 implemented — TOTP 2FA setup/verify/disable with AES-256-GCM secret encryption, conditional login flow (password-only vs. password+TOTP via a short-lived challenge token), and a dual-context `/2fa/verify` route serving both the enable-2FA and login-completion flows. Fixed a privilege-escalation gap where the challenge token could otherwise be reused as a real access token. Verified against the real Docker Compose stack end-to-end, including an independent RFC 6238 cross-check. Status → review.
