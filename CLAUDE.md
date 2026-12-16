# NEXUS — guide for Claude

Personal "second brain" Android app (Expo / React Native) with a self-hosted Fastify API.
Single user (Mel). **Local-first**: every screen works from the phone's database; the PC/API is a
backup and the place where AI jobs run. User-facing docs: `README.md` (kept up to date in the
same commit as each feature). Vision: `NEXUS_project.md`.

## Layout

```
apps/api/        Fastify 4 + Prisma 5 (PostgreSQL 16), BullMQ workers (Redis), Neo4j graph, Vitest
  src/routes/<domain>/   one folder per domain (notes, workouts, nutrition, weight, coach, sync…)
  src/services/          business logic (*-service.ts), tests next to them (*.test.ts)
  src/lib/               pure helpers (energy-model.ts, nexus-today.ts…)
  src/workers/           BullMQ jobs (maintenance-worker.ts holds the schedules)
  prisma/schema.prisma   56 models; migrations in prisma/migrations
  tests/integration/     integration tests — always on a separate `<db>_test` database
apps/mobile/     Expo SDK 56, Expo Router, WatermelonDB, TanStack Query, Zustand
  app/(tabs)/            tabs: index (Accueil), esprit, menu, sante, savoir, sport, voies
  app/<feature>/         other screens
  src/<domain>/          domain code (training, nutrition, energie, memoire, learning, voies…)
  src/offline/           WatermelonDB schema + sync queue (sync-executor.ts)
  src/components/ui/     shared UI (ArrangeableStack, TextField, KeyboardModal…)
packages/types/  @nexus/types — shared types AND pure rules used by both API and phone (calendar.ts…)
infrastructure/  docker-compose (local, Oracle), scripts (start, backup, restore-test)
```

There is no web app any more (no Pinia, no `apps/web`), and no Ollama/Whisper container:
AI is Gemini (and Claude when the PC is reachable). Old ARCH rules mentioning them are obsolete.

## Commands

```bash
pnpm typecheck                              # all packages
pnpm lint                                   # eslint + mobile UI rules (check-ui-rules.mjs)
pnpm --filter @nexus/api test               # all API tests (slow: prefer a target below)
pnpm --filter @nexus/api exec vitest run src/services/coach-service.test.ts   # one file
pnpm --filter @nexus/api exec prisma migrate dev --name <name>                # schema change
```

Run the narrowest test that covers the change, and pipe long output through `tail`.
The mobile app has no automated tests: check it with `pnpm --filter @nexus/mobile typecheck` and lint.

## Rules that still hold

- Shared types and pure logic go in `@nexus/types`, never duplicated between API and mobile.
- IDs are UUID v4 (`crypto.randomUUID()`), generated on the phone for offline writes.
- Every mobile write is local first (WatermelonDB), queued, pushed by `/api/v1/sync`
  (idempotency key, last-write-wins on `updatedAt`, deletions as tombstones).
- API responses use the envelope `{ data, error }`; inputs validated with Zod.
- Async/AI work runs in BullMQ workers, never inline in a route handler.
- Open Food Facts is only called through the API.
- Zustand holds UI/session state only; TanStack Query owns server data.
- Mobile UI: every tab's cards sit in `ArrangeableStack` (or `DragList`); text inputs use
  `TextField` / `PasswordField`, modals with a keyboard use `KeyboardModal` (enforced by lint).
- Integration tests never touch the real database (`tests/load-real-env.ts`).

## Conventions

- Code, comments and BMAD documents in English; app UI in French.
- Commits: `type(scope): summary` (feat, fix, docs, build…), one subject per commit.
- Env vars prefixed `NEXUS_`; secrets only in `.env`.
- Mobile Prettier: `--semi --single-quote --print-width 120`.
- A new feature ships with its tests and its README update.

## BMAD

The BMAD tooling itself (`_bmad/`, `.claude/skills/`) is third-party and not included in this repository;
only its outputs are.

Config: `_bmad/bmm/config.yaml`. Outputs in `_bmad-output/`:
- `planning-artifacts/epics/` — **sharded**: `index.md` + one file per epic. Read only the epic you
  need. Add a new epic as a new file and link it in `index.md`; never recreate a whole `epics.md`
  (BMAD would then prefer it over the shards).
- `planning-artifacts/architecture.md` — read the relevant section only (`## ` headings).
- `implementation-artifacts/<epic>-<story>-<slug>.md` — story files; `deferred-work.md`.

## Working economically

- Read the files a task needs, not whole folders; search with `grep` before opening.
- For a small change, prefer `bmad-quick-dev` over the full create-story → dev-story → code-review cycle.
- When a task is finished and the next one does not need this conversation, say so in one line
  so Mel can run `/clear`.

## Agents (`.claude/agents/`) — Mel allows using them without asking each time

  - `test-runner`: any test/typecheck/lint run with long output. `android-builder`: every Android build.
  - `nexus-dev`: implementing a written story; then `nexus-reviewer` on its diff before proposing a commit.
  - `sync-guard`: whenever a Prisma model, the mobile offline schema or a synced type changes.
  - `test-writer`: adding tests. `curriculum-checker`: after renames/refactors.
  - `expo-upgrader` and `security-auditor`: only when Mel asks.
  - Small fixes stay in the main session.