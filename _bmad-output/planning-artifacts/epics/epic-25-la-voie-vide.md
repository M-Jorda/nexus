# Epic 25: La Voie — Vide

Added 2026-09-26. PRD §4.17, FR-59 … FR-61. Completes the five rings (Epics 21–25).

## Story 25.1: API — retreat and let-go
Retreat (one per user and month) + PruneKeep (migration 20260926200000_vide). void-service: retreatStats (per ring), runMonthlyRetreat (Gemini JSON with VOID_INSTRUCTION, template fallback, idempotent) scheduled `0 9 1 * *` Europe/Paris, pruneItems (weak socles, stale/overdue tasks, not active battle steps, minus kept), prune actions (keep 60 d / archive / done / delete, owned, allowed per type). Routes GET /void, POST /void/prune.

## Story 25.2: Mobile — Vide card and screen, silence
Accueil "La Voie · Vide" below Vent (last retreat's title + intention, or the date of the first; "N choses à laisser partir"; "Silence" on the day of the Void). Vide screen: day-of-the-Void switch, the retreat by ring, the let-go list with its actions. Reminder `coach:retreat` the 1st at 09:05 + switch; `voidDay` filters the day's reminders and the background coach check. JS only.

## Layout change (Mel, 2026-09-26): the Voies tab
The five rings move to their own tab "Voies" (after Accueil): Terre, Eau (new card: learnings per socle with the learn mic, minimal versions, proposed goal adjustment), Feu, Vent, Vide. Accueil keeps only two half tiles: Terre (socles done / 5, dots) and Feu (countdown + battle title), both opening Voies.
