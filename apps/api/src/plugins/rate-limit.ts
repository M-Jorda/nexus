import fastifyRateLimit from '@fastify/rate-limit'
import fp from 'fastify-plugin'

// architecture.md's Redis section lists rate-limiting as a Redis use case,
// but that's for a horizontally-scaled deployment sharing counters across
// instances — this app is a single-process, mono-user/LAN service (same
// constraint already documented throughout deferred-work.md), so the
// plugin's default in-memory store is sufficient and avoids a footgun: a
// Redis-backed store would share counters across every `buildApp()` call in
// the same process, including the integration test suite, which builds a
// fresh app per test file and fires dozens of requests per run.
//
// 100 req/min per IP on every route (architecture.md §Security middleware).
// Individual routes (auth login, 2FA verify) opt into a stricter bucket via
// their own `config.rateLimit` — see routes/auth/login.ts and
// routes/auth/2fa/verify.ts.
export default fp(async (fastify) => {
  await fastify.register(fastifyRateLimit, {
    // NEXUS_RATE_LIMIT_PER_MINUTE: the integration tests raise it (a file
    // like sync-generic.test.ts fires over 100 requests in a minute).
    max: Number(process.env.NEXUS_RATE_LIMIT_PER_MINUTE) || 100,
    timeWindow: '1 minute',
    // The plugin `throw`s whatever this returns (see its source), so it must
    // be Error-like. The default builder throws a plain `Error` with a
    // `statusCode` but no `code` string — plugins/error-handler.ts's generic
    // fastify-style-error branch requires both (the same shape real
    // `@fastify/error`-based plugin errors carry, e.g. multipart's file-size
    // limit), so the unstyled default fell through to a raw 500 instead of a
    // clean 429. Giving it a `code` here is enough to route it through that
    // existing branch and get this app's normal `{ data, error }` envelope.
    errorResponseBuilder: (_req, context) => {
      const err = new Error(`Too many requests. Retry in ${context.after}.`) as Error & {
        code: string
        statusCode: number
      }
      err.code = 'RATE_LIMIT_EXCEEDED'
      err.statusCode = 429
      return err
    },
  })
})
