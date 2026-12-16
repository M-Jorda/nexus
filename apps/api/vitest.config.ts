import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    setupFiles: ['./tests/vitest-setup.ts'],
    // Isolated <name>_test database, migrated before the run (see
    // tests/load-real-env.ts for why tests must never touch the live one).
    globalSetup: ['./tests/global-setup.ts'],
    // Mel, 2026-09-28: each integration file boots the whole app (Prisma's
    // native engine, Postgres, Redis, Neo4j) in ~9 s; 15 of them at once on
    // a 16-core WSL box sharing Docker overran the 10 s hook limit, and the
    // thread pool once crashed in Prisma's engine on thread teardown.
    // Separate processes, at most 6 at a time, 20 s for setup/cleanup hooks.
    pool: 'forks',
    poolOptions: { forks: { minForks: 1, maxForks: 6 } },
    hookTimeout: 20_000,
  },
})
