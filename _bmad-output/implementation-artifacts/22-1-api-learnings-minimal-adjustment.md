# Story 22.1: API — learnings, minimal version, Sunday adjustment

Status: done

## Story
As Mel, I want what I learn filed under my socles, an easier version offered when I slip, and my goals adjusted to my practice.

## Done
- Migration `20260926140000_eau` (additive): Habit.minimal, Card.habitId (SET NULL), PendingLearning. Applied live 2026-09-26 after backup `backups/manual/nexus-pre-eau-2026-09-26.dump` (35 tables verified).
- `services/learning-service.ts` linkLearning; sort-service: `socle` on cards, socles in the prompt, pending learnings consumed in the sort transaction.
- practice-service: minimal / struggling / learnings, recordLearning, setup updates minimal. Route POST /practice/learning. Cards filter `habitId`.
- coach-service `stepsAdjustment` (±, ≥ 4 days, rounded to 500) → review `adjust`.
- Tests: practice integration 7, coach unit +1, sort unit updated. Full suite 482/482; live counts unchanged.
- Mel's minimal versions set live (20 min de marche, 30 min sur un exercice, 10 min de gainage ou de pompes, 1 problème d'échecs, 10 min de crochet).
