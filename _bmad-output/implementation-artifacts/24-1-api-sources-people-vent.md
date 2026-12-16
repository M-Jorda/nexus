# Story 24.1: API — sources, people, the Vent

Status: done

## Done
- Migration `20260926180000_vent` (additive): Card.source, Card.personId (SET NULL). Applied live 2026-09-26 after backup `backups/manual/nexus-pre-vent-2026-09-26.dump` (37 tables verified).
- sort-service: `source` on cards (prompt + schema), person match → personId; digest keep sets source; card-service source/personId + filter; `services/vent-service.ts` getVent / ventLine; GET /practice/vent; review prompt line.
- Bug caught by the tests: `optionalText` turned an absent source into null (an edit would wipe it) → own schema.
- Tests: `tests/integration/routes/vent.test.ts` (4), sort unit updated. Full suite 492/492; live counts unchanged.
