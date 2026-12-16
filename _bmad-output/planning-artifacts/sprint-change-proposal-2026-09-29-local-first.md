---
title: Sprint Change Proposal — local-first, the PC as a backup (Epics 26–29)
date: 2026-09-29
status: approved
approved: 2026-09-29 (Mel — "Oui aux choix par défaut": OQ-1 coach texts PC-made and pulled back, OQ-2 reminder after 7 days without a backup, OQ-3 retreat and digest stay on the PC)
source: Mel, 2026-09-29 — "avoir toute la data sur le téléphone, et lorsque reconnecté au serveur, envoyer les données au serveur ; le serveur ne servirait plus que d'une sauvegarde au cas où"
mode: batch
---

# Sprint Change Proposal: local-first NEXUS

## 1. The request
Every piece of Mel's data lives on the phone and every screen works without the PC. When the PC is reachable
(home Wi-Fi or Tailscale, `http://100.64.0.1:3001`), the phone sends what changed; the server keeps a full
copy to restore a new phone. The server is no longer where the app reads from.

## 2. Where we are (inventory, 2026-09-29)
- **Already local-first** (WatermelonDB + sync queue, `apps/mobile/src/offline/`): notes, dreams, habit logs,
  meals, events, people, mentions, weigh-ins, exercises, workouts (log → exercise → set). CIQUAL is embedded
  (`src/data/ciqual.json`). The React Query cache is persisted, so read-only screens show their last data offline.
- **Server-only user data** (Prisma models with no local table): Habit, EventCategory, EventCompletion, EventMeta,
  Recipe + RecipeIngredient + RecipeDraft, FavoriteFood, Task, Place, Fact, Card, JobApplication, JobInterview,
  ExamenLog, PendingLearning, Battle, Retreat, PruneKeep, TechLesson / TechConceptProgress / TechQuiz / TechTerm /
  TechTopic, DailyActivity (read from Health Connect on the phone, pushed), CoachAlert, WeeklyReview, Digest,
  AiAction, ChatQuery.
- **Server computations**: energy estimate (`apps/api/src/lib/energy-model.ts`, pure), coach trends and weekly
  review, monthly retreat, 10 BullMQ schedules (`maintenance-worker.ts`: 23:50, 1st 9:00, 12:05, 12:00, Sunday
  19:00, 20:30, Sunday 20:00, 1st 9:30, hourly catch-up, digest).
- **Needs the PC by nature**: Whisper transcription, AI sorting of dictations, Gemini chat, embeddings + Neo4j
  graph and semantic search, the dev digest (IMAP), Gemini phrasing of coach texts.

## 3. Design (defaults, to confirm)
1. **One sync engine for everything.** Generalise the existing queue (`sync-executor.ts`, server `SyncOperation`
   with `sync_key` idempotency and versions) to every user table: each write is local first, queued, pushed when
   the PC answers `/health`; a pull brings back what the server produced (AI results, coach texts). Conflicts:
   one user, rare — last writer wins per record (`updatedAt`), deletions as tombstones (as training does today).
2. **Computations move to the phone when they are rules.** `energy-model.ts` and the coach's trend rules become a
   shared pure package used by both sides; alerts and reminders become local notifications (already the pattern
   for reminders and the Voie). The server keeps its copy of the rules only to produce the same numbers on backup.
3. **AI stays on the PC, queued.** A dictation is saved with its audio and shown "à trier"; transcription, sorting,
   chat and search run when the PC is reached, and their results come back through the pull. Offline, the chat
   and semantic search say so; text search runs locally (WatermelonDB `LIKE`).
4. **Barcodes without the PC.** The phone calls Open Food Facts directly (public API, needs internet, not the PC),
   the server lookup stays as a fallback.
5. **The server as a backup.** A "Sauvegarde" line in Réglages: last successful push, items waiting. A new or reset
   phone restores everything from the server in one pull (first login). The existing nightly `backup.sh` dumps
   stay as the second copy.

## 4. Epics (proposed)
- **Epic 26 — Sync engine for every table**: generic local tables + push/pull for the server-only data above
  (habits and event categories first, then recipes/favourites, Mémoire — tasks, places, facts, cards —,
  job applications, the Voie tables, tech learning), WatermelonDB migrations, API sync handlers, restore on a
  new phone. The largest epic; split per domain (≈ 5 stories).
- **Epic 27 — Rules on the phone**: shared `@nexus/rules` package (energy estimate, coach trends, weekly figures),
  local schedules and notifications replacing the server ones that don't need AI.
- **Epic 28 — AI as a queue**: dictation/transcription/sorting queue visible on the phone, results pulled back,
  offline states for chat and search, local text search.
- **Epic 29 — Backup view and barcode offline**: Réglages → Sauvegarde, first-login restore, Open Food Facts from
  the phone.

## 5. Questions for Mel — answered 2026-09-29: the defaults
- OQ-1: coach texts written by Gemini (weekly review) — keep them PC-made and pulled back (default), or a template
  text on the phone when the PC hasn't been reached for days?
- OQ-2: how long may the phone go without reaching the PC before a reminder "sauvegarde en retard"? (default 7 days)
- OQ-3: the server's own schedules (retreat of the month, digest) — keep them on the PC (default).

## 6. Risks
- Database migrations on the phone for ~25 tables: each done as a versioned WatermelonDB migration, tested on
  NEXUS Dev before the release build.
- Duplicate rules (phone + server) drifting apart: avoided by the shared package (Epic 27).
- A first push after weeks offline: batched and idempotent (`sync_key`), as the training sync is today.
