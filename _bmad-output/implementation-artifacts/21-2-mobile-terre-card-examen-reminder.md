# Story 21.2: Mobile — Terre card, examen dictation, evening reminder

Status: review

## Story
As Mel, I want to see and check my socles on Accueil, and dictate my evening examen, so the practice fits in my day.

## Done
- `src/components/accueil/TerreTile.tsx` on Accueil, below the calendar.
- `usePractice`, `useToggleSocle` (optimistic, through `useLogHabit`), `practice` API.
- `app/dictate.tsx`: `mode=examen` shows the 3 questions and posts /practice/examen after upload.
- Reminder `coach:examen` at 21:30 (skipped once done) and the "Examen du soir" switch.
- tsc clean, Android bundle builds. JS only: reaches the phone with a Metro reload, no APK needed.

## To test (Mel)
Check a manual socle; walk until the goal (the steps socle checks itself on the next sync); log a set (Sport checks itself); after 18:00, "Examen du soir".
