import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))

// The tests' own database: same server as the app's, `<name>_test` database.
// Integration tests used to hit the *live* database; an unscoped cleanup
// then wiped real data (2026-09-23 incident, see safe-cleanup.ts). They must
// never touch it again — hence the rewrite below and assertTestDatabase().
export function toTestDatabaseUrl(url: string): string {
  const parsed = new URL(url)
  if (!parsed.pathname.endsWith('_test')) {
    parsed.pathname = `${parsed.pathname}_test`
  }
  return parsed.toString()
}

export function assertTestDatabase(url: string | undefined): void {
  if (!url || !new URL(url).pathname.endsWith('_test')) {
    throw new Error(
      `Refusing to run tests against a non-test database (${url ? new URL(url).pathname : 'unset'})`,
    )
  }
}

export function loadRealEnv(): void {
  const envPath = resolve(here, '../../../.env')
  const content = readFileSync(envPath, 'utf-8')

  for (const line of content.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq === -1) continue
    const key = trimmed.slice(0, eq).trim()
    const value = trimmed.slice(eq + 1).trim()
    process.env[key] = value
  }
  // Real secrets/hosts from .env, but never the real database.
  process.env.NEXUS_DATABASE_URL = toTestDatabaseUrl(process.env.NEXUS_DATABASE_URL ?? '')
  assertTestDatabase(process.env.NEXUS_DATABASE_URL)
  // Same for Redis (Story 16.1): the running api container's BullMQ workers
  // listen on database 0, so jobs a test enqueued there were picked up by
  // the live workers (and vanished from the test's view). Tests use db 1.
  process.env.NEXUS_REDIS_URL = toTestRedisUrl(process.env.NEXUS_REDIS_URL ?? '')
  // Never Mel's Claude subscription either (2026-10-05): with the token, a
  // test reached the real `claude` and spent the quota. Claude-side behaviour
  // is tested with a fake binary (services/ai/claude-cli.test.ts).
  delete process.env.NEXUS_CLAUDE_OAUTH_TOKEN
  // A test file may fire over the 100 requests a minute of production.
  process.env.NEXUS_RATE_LIMIT_PER_MINUTE = '1000'
}

const TEST_REDIS_DB = 1

export function toTestRedisUrl(url: string): string {
  const parsed = new URL(url)
  parsed.pathname = `/${TEST_REDIS_DB}`
  return parsed.toString()
}
