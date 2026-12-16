# Epic 26: Local-first — sync engine for every table

Added 2026-09-29 (sprint-change-proposal-2026-09-29-local-first.md, approved). Every user table lives in WatermelonDB, is written locally first and pushed/pulled through the generalised `SyncOperation` queue (sync_key idempotency, last writer wins on updatedAt, tombstones).

## Story 26.1: Generic sync engine + habits and event categories
Generalise sync-executor / training-sync-plan into one engine for any table; Habit, EventCategory, EventCompletion, EventMeta local and synced.

## Story 26.2: Recipes and favourite foods
Recipe + RecipeIngredient + RecipeDraft and FavoriteFood local and synced; recipes usable offline.

## Story 26.3: Mémoire — tasks, places, facts, cards
Task, Place, Fact, Card local and synced; reminders keep working from local data.

## Story 26.4: Job applications and the Voie
JobApplication, JobInterview, ExamenLog, PendingLearning, Battle, Retreat, PruneKeep local and synced.

## Story 26.5: Tech learning and restore on a new phone
TechLesson, TechConceptProgress, TechQuiz, TechTerm, TechTopic local and synced; first login on an empty phone restores everything in one pull.

## Story 26.6: The legacy tables read on the phone
Added 2026-09-30 (Story 26.5's finding): notes, dreams, meals, events, people, mentions and weigh-ins are written
offline but read from the PC first. They join the engine (per-change keys, snapshot pull) and their screens read
the phone, so a new phone restores them and every screen works without the PC.
