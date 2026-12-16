import { loadRealEnv } from './load-real-env.js'

// Runs before each test file's own module graph is evaluated — some
// service modules (e.g. queue-registry.js) call parseEnv() as a top-level
// side effect on import, even under vi.mock(), so env vars must be in
// process.env before any test file's static imports execute. Test files
// that only need this for their own dynamic imports (see notes.test.ts)
// still call loadRealEnv() themselves too — that's redundant but harmless.
loadRealEnv()
