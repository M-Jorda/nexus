import { execSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertTestDatabase, loadRealEnv } from './load-real-env.js'

// Brings the isolated test database (<name>_test, created on first run) up
// to the current migrations before any test file runs.
export default function setup(): void {
  loadRealEnv()
  assertTestDatabase(process.env.NEXUS_DATABASE_URL)
  execSync('npx prisma migrate deploy', {
    cwd: resolve(dirname(fileURLToPath(import.meta.url)), '..'),
    env: process.env,
    stdio: 'ignore',
  })
}
