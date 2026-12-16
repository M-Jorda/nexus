# Story 21.1: API — socles, principle, examen

Status: done

## Story
As Mel, I want my daily socles checked, counted and reviewed, so the Earth ring becomes a daily practice.

## Done
- Migration `20260926100000_practice` (additive): Habit.socle, Habit.autoRule, ExamenLog. Applied live 2026-09-26 after backup `backups/manual/nexus-pre-practice-2026-09-26.dump` (34 tables verified).
- `services/practice-service.ts`: PRINCIPLES (9), principleOf(day), applyAutoRules, today, setup, recordExamen, closeDay, weekStats.
- `routes/practice/index.ts`: GET /today, POST /setup, POST /examen.
- Maintenance scheduler `practice-close-daily` (23:50 Europe/Paris).
- Coach weekly review: complete days + examens in the prompt and stats.
- Tests: `tests/integration/routes/practice.test.ts` (5). Full suite 479/479; live counts unchanged.
- Mel's 5 socles created live (steps, Études ou travail, workout, échecs, crochet).
