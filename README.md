# NEXUS — a local-first "second brain" with AI

**English** · [Français](README.fr.md) · [Español](README.es.md)

An Android app and its self-hosted API: notes and voice dictation, calendar, nutrition, training, habits and a
progression game, with AI that sorts, links and coaches. I built it because I wanted one tool for my own daily life,
and I use it as the place where I learn to ship AI features that have to work outside a demo.

**[Live web demo](https://melchior-jorda.online/nexus)** — fictional data, nothing is saved. The full app is Android.

<p>
  <img src="docs/screenshots/health.png" width="260" alt="Health screen: weekly calories and macros">
  <img src="docs/screenshots/sport.png" width="260" alt="Sport screen: progression of all exercises">
  <img src="docs/screenshots/journey.png" width="260" alt="Path screen: daily goals and regularity">
</p>

| | |
| --- | --- |
| **Scope** | Solo project, June 2026 – present |
| **Code** | TypeScript monorepo: Expo / React Native app, Fastify API, shared package |
| **Data** | PostgreSQL (60 Prisma models), Redis + BullMQ, Neo4j, SQLite on the phone |
| **AI** | Claude and Gemini, embeddings and retrieval, speech-to-text, structured output, tool-like actions |
| **Tests** | 1,094 API unit and integration tests (Vitest) |

## Engineering problems worth a look

### 1. The phone must work when the server is off
Every screen reads and writes the phone's own database. Writes are queued and pushed to `/api/v1/sync` with an
idempotency key, last-write-wins on `updatedAt`, and tombstones for deletions. Rules that must give the same answer on
both sides (calendar recurrence, XP, note sorting) are pure functions written once in
[`packages/types`](packages/types/src) and imported by the API and the app.

→ [`offline/`](apps/mobile/src/offline) · [`sync-service.ts`](apps/api/src/services/sync-service.ts)

### 2. An LLM provider will fail: plan for it
Claude answers first (run as a subprocess, at most two at once, its token never reaching logs); errors are classified
(quota, auth, unavailable, bad response) and Gemini takes over. When the server itself is unreachable, the phone calls
Gemini directly with the same prompts and the same parsing rules, and the server later accepts that result instead of
paying for a second call.

→ [`claude-cli.ts`](apps/api/src/services/ai/claude-cli.ts) ·
[`llm-chat-service.ts`](apps/api/src/services/ai/llm-chat-service.ts) · [`mobile/src/ai`](apps/mobile/src/ai)

### 3. Model output is untrusted input
- Structured output with a schema, then validation in code before anything is stored.
- The assistant can create, edit and delete data: each action can be undone, and a deletion or more than three changes
  wait for an explicit "yes" ([`assistant/kit.ts`](apps/mobile/src/assistant/kit.ts)).
- The weekly narrative is rejected if it contains a number that is not in the facts it was given, or forbidden health
  talk; a deterministic template replaces it ([`validateChapter`](packages/types/src/xp-adventure.ts)).

### 4. Retrieval tuned on measurements, not defaults
Chat over my notes uses embeddings and cosine similarity. The similarity floor moved from 0.55 to 0.70 after measuring
that, with this embedding model, unrelated notes still scored up to 0.64
([`rag-service.ts`](apps/api/src/services/rag-service.ts)).

### 5. An app that teaches its own code
A nightly lesson explains a concept using the actual files of this repository, then schedules spaced-repetition
quizzes. It forces me to understand what was generated.

→ [`tech-curriculum.ts`](apps/api/src/data/tech-curriculum.ts)

### 6. Basics that should not be skipped
scrypt password hashing, short-lived JWT with refresh tokens, TOTP 2FA with secrets encrypted at rest (AES-256-GCM),
rate limiting, Zod validation on inputs, background AI work in queue workers, backups with a
restore drill, and integration tests that refuse to run against anything but a `_test` database (a rule added after a
test wiped real data).

## How I work with AI

This project was written largely with **Claude Code**. My part is deciding what to build and why, choosing between
architecture options, writing and arbitrating specs, testing on a real phone, and setting the rules the agents must
follow. The method is in the repository, not just claimed:

- [`CLAUDE.md`](CLAUDE.md) — the project rules an agent reads first
- [`.claude/agents/`](.claude/agents) — specialised agents: implementer, reviewer, sync-layer checker, security auditor…
- [`_bmad-output/`](_bmad-output) — PRD, architecture, epics, stories and change proposals (BMAD method), including
  the decisions that were later reversed

**Multi-agent workflow:** Opus reviews, Sonnet implements, Haiku builds. One session delivered 4 features with 826/827
API tests passing at the time, for an estimated 27–53% fewer tokens than a single-agent run (simulated, not measured).

**A grounding bug worth remembering:** a note written offline was dated when it reached the server, so the model
scheduled “tomorrow” a day late. A note's relative dates now count from the day it was written.

## What is not done

- No automated tests for the mobile UI: typecheck, lint and manual testing on the device only.
- No evaluation benchmark for the AI features yet: quality is checked by validators and by use, not scored.
- Designed for one person or a few trusted accounts, not for multi-tenant production.
- The interface is available in French, English and Spanish, but many prompts, internal documents and some code
  comments are in French.

## Architecture

```
┌──────────────── Android phone ────────────────┐
│ Expo / React Native · WatermelonDB (SQLite)   │
│ TanStack Query · Zustand · Health Connect     │──── direct Gemini call when the server is off
└───────────────────┬───────────────────────────┘
                    │ REST /api/v1 + offline queue (/sync)
┌───────────────────▼──────── Docker ───────────┐
│ Fastify API · Zod · JWT + 2FA                 │
│  ├─ PostgreSQL + Prisma  (source of truth)    │
│  ├─ Redis + BullMQ       (AI and upkeep jobs) │
│  ├─ Neo4j                (idea graph)         │
│  └─ Claude / Gemini      (+ optional Whisper) │
└───────────────────────────────────────────────┘
```

```
apps/api/        routes, services, workers, Prisma schema, tests
apps/mobile/     screens (Expo Router), offline database, domain code
packages/types/  types and pure rules shared by both
infrastructure/  docker-compose, start / backup / restore scripts
```

## Run it

Full guide, from an empty PC to a connected phone: **[INSTALLATION.md](INSTALLATION.md)**.

```bash
pnpm install
pnpm --filter @nexus/api exec prisma generate
pnpm --filter @nexus/types build
cp .env.example .env                      # fill in the values
./infrastructure/scripts/start.sh         # Postgres, Redis, Neo4j, API, proxy

pnpm typecheck && pnpm lint
pnpm --filter @nexus/api test             # needs the databases above and a `_test` database
```

## Credits and licence

Exercise data from [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (public domain). Food data from
[Open Food Facts](https://world.openfoodfacts.org) (ODbL) and the ANSES **CIQUAL** table (Licence Ouverte).

[MIT](LICENSE) © Melchior Jorda
