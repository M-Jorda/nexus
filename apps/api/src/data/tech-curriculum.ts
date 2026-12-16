// Mel, 2026-09-28 — the evening lesson's syllabus: NEXUS itself, explained.
// Each concept is taught from a real problem of this codebase (`hook`), then
// its solution, trade-offs and uses elsewhere; `files` ground the lesson in
// the actual code (read from the repo, see learning-service.ts). Order is the
// default path; `requires` keeps a concept for after its prerequisites.
// Levels: 1 the idea, 2 how it works, 3 the fine print. A concept that comes
// back for review is taught one level deeper each time.

// Mel, 2026-09-28: the evening follows difficulty — every level-1 concept
// first, then level 2, then 3 (prerequisites still respected). A file may
// carry an anchor, "path#Heading", to excerpt the part of a long document
// around it (the architecture decisions) rather than its first page.
export interface TechConcept {
  id: string
  title: string
  domain: 'architecture' | 'backend' | 'data' | 'mobile' | 'infra' | 'ai' | 'quality' | 'decision'
  level: 1 | 2 | 3
  requires: string[]
  files: string[]
  hook: string
}

const ARCHITECTURE = '_bmad-output/planning-artifacts/architecture.md'
const STACK = '_bmad-output/planning-artifacts/prds/prd-NEXUS-2026-06-18/addendum.md'

export const TECH_CURRICULUM: TechConcept[] = [
  {
    id: 'monorepo-pnpm',
    title: 'A monorepo with pnpm workspaces',
    domain: 'architecture',
    level: 1,
    requires: [],
    files: ['pnpm-workspace.yaml', 'package.json', 'packages/types/src/index.ts'],
    hook: 'The phone and the server both need the same Event type: how does one repo hold two apps and a shared package without copying code?',
  },
  {
    id: 'rest-api-fastify',
    title: 'A REST API with Fastify',
    domain: 'backend',
    level: 1,
    requires: ['monorepo-pnpm'],
    files: ['apps/api/src/app.ts', 'apps/api/src/routes/calendar/index.ts'],
    hook: 'When the phone asks for September\'s calendar, what exactly travels over the network and who answers it?',
  },
  {
    id: 'validation-zod',
    title: 'Validating input at the boundary with Zod',
    domain: 'backend',
    level: 1,
    requires: ['rest-api-fastify'],
    files: ['apps/api/src/schemas/event-schema.ts'],
    hook: 'An event whose end date is before its start date must never reach the database — where is that stopped, and why there?',
  },
  {
    id: 'relational-modeling',
    title: 'Modelling data in a relational database',
    domain: 'data',
    level: 1,
    requires: [],
    files: ['apps/api/prisma/schema.prisma'],
    hook: 'A weekly workout is one row, yet each Monday can be checked on its own: how do tables and relations express that?',
  },
  {
    id: 'orm-prisma-migrations',
    title: 'An ORM and schema migrations with Prisma',
    domain: 'data',
    level: 2,
    requires: ['relational-modeling'],
    files: ['apps/api/prisma/schema.prisma', 'apps/api/prisma/migrations/20260927220000_calendar/migration.sql'],
    hook: 'The calendar added nine columns to a table already full of real events: how do you change a live database without losing a row?',
  },
  {
    id: 'jwt-auth',
    title: 'Authentication with JWT access and refresh tokens',
    domain: 'backend',
    level: 2,
    requires: ['rest-api-fastify'],
    files: ['apps/api/src/services/auth-service.ts', 'apps/api/src/routes/auth/login.ts'],
    hook: 'The logs are full of 401s followed by a successful refresh — is that an attack, a bug, or exactly the design?',
  },
  {
    id: 'totp-2fa',
    title: 'Two-factor authentication with TOTP',
    domain: 'backend',
    level: 2,
    requires: ['jwt-auth'],
    files: ['apps/api/src/services/auth-service.ts'],
    hook: 'Moving to a new server with a fresh encryption key would have locked the user out of 2FA for good: why?',
  },
  {
    id: 'rate-limiting',
    title: 'Rate limiting a public API',
    domain: 'backend',
    level: 2,
    requires: ['rest-api-fastify'],
    files: ['apps/api/src/plugins/rate-limit.ts'],
    hook: 'The API was safe while only the home Wi-Fi could reach it; what changes the day it faces the internet?',
  },
  {
    id: 'job-queues',
    title: 'Background jobs with queues (BullMQ and Redis)',
    domain: 'backend',
    level: 2,
    requires: ['rest-api-fastify'],
    files: ['apps/api/src/workers/queue-registry.ts', 'apps/api/src/workers/maintenance-worker.ts'],
    hook: 'Transcribing a dictation takes seconds and Gemini sometimes says "quota exceeded": why does the phone never wait for it?',
  },
  {
    id: 'offline-first',
    title: 'Offline-first mobile apps',
    domain: 'mobile',
    level: 2,
    requires: ['rest-api-fastify'],
    files: ['apps/mobile/src/offline/network-monitor.ts', 'apps/mobile/src/offline/sync-executor.ts'],
    hook: 'Two dictations made far from the PC sat on the phone all day, never sent: what does "offline-first" really require?',
  },
  {
    id: 'idempotency',
    title: 'Idempotency: making retries safe',
    domain: 'backend',
    level: 2,
    requires: ['offline-first'],
    files: ['apps/api/src/services/idempotency.ts', 'apps/api/src/services/sync-service.ts'],
    hook: 'The upload succeeded but the phone timed out and sent it again: why is there still only one note?',
  },
  {
    id: 'local-database-migrations',
    title: 'Migrating a database that lives on the phone',
    domain: 'mobile',
    level: 3,
    requires: ['orm-prisma-migrations', 'offline-first'],
    files: ['apps/mobile/src/offline/schema.ts', 'apps/mobile/src/offline/migrations.ts'],
    hook: 'You cannot run a migration by hand on a phone in a pocket: how does the app upgrade its own SQLite file safely?',
  },
  {
    id: 'server-state-cache',
    title: 'Server state, caching and optimistic updates',
    domain: 'mobile',
    level: 2,
    requires: ['offline-first'],
    files: ['apps/mobile/src/lib/query-client.ts', 'apps/mobile/src/hooks/useEvents.ts'],
    hook: 'Ticking a workout shows the check instantly, before the server has answered: what if the server then says no?',
  },
  {
    id: 'concurrency-locks',
    title: 'Concurrency and advisory locks',
    domain: 'data',
    level: 3,
    requires: ['orm-prisma-migrations'],
    files: ['apps/api/src/services/calendar-service.ts', 'apps/api/src/services/energy-service.ts'],
    hook: 'Two screens open the calendar at the same instant and both see "no domains yet": why are there not ten domains?',
  },
  {
    id: 'pure-shared-logic',
    title: 'Pure functions shared between server and phone',
    domain: 'architecture',
    level: 2,
    requires: ['monorepo-pnpm'],
    files: ['packages/types/src/calendar.ts'],
    hook: 'The server checks a workout automatically and the phone draws it offline: how do both agree on "every Monday and Thursday"?',
  },
  {
    id: 'dates-and-time-zones',
    title: 'Dates, time zones and calendar arithmetic',
    domain: 'architecture',
    level: 2,
    requires: ['pure-shared-logic'],
    files: ['packages/types/src/calendar.ts', 'apps/mobile/src/components/ui/DateField.tsx'],
    hook: 'A bill on the 31st, a birthday on 29 February, a date built at midnight on the night clocks change: why is date code a minefield?',
  },
  {
    id: 'layout-flexbox',
    title: 'Layout with Flexbox and the pixel grid',
    domain: 'mobile',
    level: 2,
    requires: [],
    files: ['apps/mobile/src/components/calendar/CalendarMonthGrid.tsx'],
    hook: 'September showed "ven 4, sam 5, lun 6": every Sunday had vanished — and the date maths were right all along.',
  },
  {
    id: 'native-modules',
    title: 'Native modules, config plugins and prebuild in Expo',
    domain: 'mobile',
    level: 3,
    requires: ['layout-flexbox'],
    files: ['apps/mobile/src/components/ui/DateField.tsx', 'apps/mobile/app.json'],
    hook: 'Installing a date picker meant rebuilding both apps, and its Material 3 dialog closed the app on sight: what lives below JavaScript?',
  },
  {
    id: 'containers-compose',
    title: 'Containers and Docker Compose',
    domain: 'infra',
    level: 1,
    requires: [],
    files: ['infrastructure/docker-compose.yml'],
    hook: 'Postgres, Redis, Neo4j, Whisper and the API start with one command and talk by name: what is actually running?',
  },
  {
    id: 'reverse-proxy-https',
    // Mel, 2026-10-10: taught from what runs now (nginx), not the Oracle plan's Caddy.
    title: 'Reverse proxies with nginx',
    domain: 'infra',
    level: 2,
    requires: ['containers-compose'],
    files: ['infrastructure/nginx/nginx.conf', 'infrastructure/docker-compose.yml'],
    hook: 'nginx answers "NEXUS" on / by itself, even when the API behind it is down: who answers what behind a proxy, and what can that hide?',
  },
  {
    id: 'backups-restore',
    title: 'Backups you can actually restore',
    domain: 'infra',
    level: 2,
    requires: ['containers-compose'],
    files: ['infrastructure/scripts/backup.sh', 'infrastructure/scripts/restore-test.sh'],
    hook: 'A test once wiped real data. A backup existed — but a backup nobody has restored is only a hope: what makes one trustworthy?',
  },
  {
    id: 'test-isolation',
    title: 'Integration tests on an isolated database',
    domain: 'quality',
    level: 2,
    requires: ['orm-prisma-migrations'],
    files: ['apps/api/tests/load-real-env.ts', 'apps/api/tests/safe-cleanup.ts'],
    hook: 'On 23 September an integration test deleted the real data: what two guards now make that impossible?',
  },
  {
    id: 'embeddings-search',
    title: 'Embeddings and semantic search',
    domain: 'ai',
    level: 2,
    requires: ['relational-modeling'],
    files: ['apps/api/src/services/ai/embedding-service.ts', 'apps/api/src/services/search-service.ts'],
    hook: 'Searching "courses" finds the note that says "acheter du poulet" — no shared word at all: how?',
  },
  {
    id: 'graph-database',
    title: 'Graph databases for linked ideas (Neo4j)',
    domain: 'data',
    level: 3,
    requires: ['embeddings-search'],
    files: ['apps/api/src/services/graph-service.ts'],
    hook: 'Postgres already stores everything, so why keep a second database only for the links between ideas?',
  },
  {
    id: 'llm-structured-output',
    title: 'Getting structured, reliable output from an LLM',
    domain: 'ai',
    level: 2,
    requires: ['validation-zod', 'job-queues'],
    files: ['apps/api/src/services/ai/llm-chat-service.ts', 'apps/api/src/services/coach-service.ts'],
    hook: 'The weekly review is written by Gemini, yet the app never crashes on a strange answer: how do you trust a model you cannot control?',
  },
  {
    id: 'energy-modelling',
    title: 'Modelling with data: from a formula to a calibrated estimate',
    domain: 'quality',
    level: 2,
    requires: [],
    files: ['apps/api/src/lib/energy-model.ts'],
    hook: 'The watch said 800 kcal for a walk worth about 300: how do you replace a number you cannot trust with one you can check?',
  },
  // Mel, 2026-09-28 — why this technology rather than another: taught from
  // the project's own decision records, never a justification made up later.
  {
    id: 'why-monorepo',
    title: 'Why a monorepo built by hand, not a starter kit',
    domain: 'decision',
    level: 1,
    requires: ['monorepo-pnpm'],
    files: [`${ARCHITECTURE}#Rationale for Monorepo-First Approach`, 'pnpm-workspace.yaml', 'package.json'],
    hook: 'T3, RedwoodJS and Blitz would have scaffolded everything in one command — why start from an empty folder instead?',
  },
  {
    id: 'why-fastify-prisma',
    title: 'Why Fastify and Prisma, not Express, NestJS or raw SQL',
    domain: 'decision',
    level: 1,
    requires: ['rest-api-fastify', 'orm-prisma-migrations'],
    files: [`${STACK}#### Backend`, 'apps/api/src/app.ts'],
    hook: 'Express is the default everyone learns first; what did NEXUS gain — and give up — by choosing Fastify and an ORM?',
  },
  {
    id: 'why-expo',
    title: 'Why React Native with Expo, not native Android or Flutter',
    domain: 'decision',
    level: 1,
    requires: ['native-modules'],
    files: [`${STACK}#### Frontend — Mobile`, 'apps/mobile/package.json', 'apps/mobile/app.json'],
    hook: 'One developer, one phone, one TypeScript codebase — yet a date picker still forced a native rebuild: was Expo the right bet?',
  },
  {
    id: 'why-watermelondb',
    title: 'Why WatermelonDB for the phone, not MMKV or plain SQLite',
    domain: 'decision',
    level: 2,
    requires: ['local-database-migrations'],
    files: [`${ARCHITECTURE}#Mobile Local Database`, 'apps/mobile/src/offline/schema.ts'],
    hook: 'MMKV is faster and Expo SQLite is built in: why pick a heavier database for a phone that is mostly online?',
  },
  {
    id: 'why-queues-redis',
    title: 'Why BullMQ on Redis, not cron jobs or doing it in the request',
    domain: 'decision',
    level: 2,
    requires: ['job-queues'],
    files: [`${ARCHITECTURE}#Cache — Redis`, 'apps/api/src/workers/queue-registry.ts'],
    hook: 'A setTimeout in the request would have been ten lines: why run Redis and a whole queue system for a personal app?',
  },
  {
    id: 'why-neo4j',
    title: 'Why a graph database next to PostgreSQL',
    domain: 'decision',
    level: 3,
    requires: ['graph-database'],
    files: [`${ARCHITECTURE}#Graph Database — Neo4j`, 'apps/api/src/services/graph-service.ts'],
    hook: 'Two databases means two things to back up, sync and keep consistent: when is that worth it — and is it, here?',
  },
  {
    id: 'why-gemini',
    // Mel, 2026-10-10: the story goes on — Claude on the PC, Gemini standing in.
    title: 'From a local model to Gemini, then Claude',
    domain: 'decision',
    level: 2,
    requires: ['llm-structured-output'],
    files: [
      '_bmad-output/implementation-artifacts/16-1-api-gemini-embeddings-chat-re-embed.md',
      'apps/api/src/services/ai/llm-chat-service.ts',
      'apps/api/src/services/ai/claude-cli.ts',
    ],
    hook: 'NEXUS was built to keep everything at home, moved its AI to Google, and now asks Claude on the PC first: what drove each move, and what did each cost?',
  },
  {
    id: 'why-oracle-hosting',
    // Mel, 2026-10-10: the id stays (progress kept); NEXUS runs on the PC at
    // home — the Oracle comparison is its history.
    title: 'Why NEXUS runs on your own PC, not in the cloud',
    domain: 'decision',
    level: 2,
    requires: ['containers-compose'],
    files: ['infrastructure/docker-compose.yml', '_bmad-output/planning-artifacts/hosting-comparison-2026-07-23.md'],
    hook: 'The July plan ended on Oracle Cloud\'s free tier, yet NEXUS runs on the PC at home and the phone reaches it through Tailscale: what does each choice cost?',
  },
]

export function conceptById(id: string): TechConcept | undefined {
  return TECH_CURRICULUM.find((concept) => concept.id === id)
}
