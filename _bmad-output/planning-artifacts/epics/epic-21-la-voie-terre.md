# Epic 21: La Voie — Terre

Added 2026-09-26 (Mel: "Lance la Terre"). PRD §4.13, FR-47 … FR-49.

## Story 21.1: API — socles, principle, examen
Habit.socle + Habit.autoRule ('steps' | 'workout'), ExamenLog (one per day, the dictated note). practice-service: the nine principles (daily rotation), today (auto rules → HabitLog, per-socle streaks, full-days streak, examenDone), setup (skips existing names), recordExamen (owned note), closeDay at 23:50 Paris (maintenance scheduler), weekStats in the Sunday review prompt. Routes GET /practice/today, POST /practice/setup, POST /practice/examen. Tests on nexus_test.

## Story 21.2: Mobile — Terre card, examen dictation, evening reminder
Accueil "La Voie · Terre" card below the calendar: principle and question, socles (tap to check, via the habit log; auto socles show steps progress), complete-days streak, "Examen du soir" button from 18:00. nexus://dictate?mode=examen shows the three questions and records the examen once uploaded. Notification at 21:30 unless done; switch "Examen du soir". JS only (no native change).
