# Epic 22: La Voie — Eau

Added 2026-09-26 (Mel: "Lance l'Eau"). PRD §4.14, FR-50 … FR-52.

## Story 22.1: API — learnings, minimal version, Sunday adjustment
Card.habitId, Habit.minimal, PendingLearning (migration 20260926140000_eau). The sort prompt lists the socles and a card may name one (`socle`), matched by name. POST /practice/learning {habitId, noteId}: filed now if the note is sorted, else at its sort; the note becomes a notion if none was drawn. /practice/today adds minimal, struggling (two missed days), learnings. GET /cards?habitId=. The weekly review gets `adjust.stepsGoal` (and its prompt mentions it). setup updates an existing socle's minimal.

## Story 22.2: Mobile — learn dictation, socle notions, minimal, apply
Terre card: a mic on manual socles → nexus://dictate?mode=learn ("Qu'as-tu appris ?"); "N notions apprises" opens the socle's notions (socle/[id]) with a dictate button; the minimal version is shown in accent after two missed days. Coach screen: "Réglage — La Voie, Eau" with "Appliquer" (sets stepsGoal). JS only.
