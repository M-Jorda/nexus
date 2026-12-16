# Epic 23: La Voie — Feu

Added 2026-09-26. First battle: "Finir le portfolio", deadline 2026-10-31. PRD §4.15, FR-53 … FR-55.

## Story 23.1: API — battles, steps, pace, coach
Battle model + Task.battleId (migration 20260926160000_feu). battle-service: toApiBattle (days left, progress, elapsed, pace ±15 %, steps with open ones first), create (409 while one is active; optional first steps), update, finish (won | abandoned), checkBattle daily 12:05 Paris (CoachAlert "battle": milestones same-day dedupe, behind 5-day quiet, overdue once), battleLine in the Sunday review. /tasks accepts battleId (owned only). The sort prompt names the battle; `battle: true` tasks join it. Routes GET /battles/active, GET /battles, POST /battles, PATCH /battles/:id, POST /battles/:id/finish.

## Story 23.2: Mobile — Feu card and battle screen
Accueil "La Voie · Feu" below Terre (days left, progress bar with a time marker, pace, next step; an invitation when none). Battle screen: steps to check, add a step, "Victoire !", "Repousser d'une semaine", "Abandonner"; new battle form (objective + deadline presets). Battle alerts open the battle (card, coach screen, notification). JS only.
