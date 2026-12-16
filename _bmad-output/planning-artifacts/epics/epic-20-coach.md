# Epic 20: Coach

Added 2026-09-25 (sprint-change-proposal-2026-09-25-coaching.md). Mel: weekly review + trend alerts + notes ↔ health links; notifications for the review and alerts (≤ 1/day); tone "coach sportif motivant".

## Story 20.1: API — trend alerts and notes ↔ health links
CoachAlert model (kind, day, title, body, data, dismissedAt, notifiedAt?); rule-based detectors (protein, calories, no workout, weight flat, sleep) run daily at 12:00 Paris and after each meal/weight/workout day closes; 7-day cooldown per kind; Gemini phrasing in the coach tone (template fallback). Notes ↔ health: keyword filter after the sort → AI link job over the last 14 days of workouts and meals → a note_link alert (or nothing). Tests with Gemini mocked.

## Story 20.2: API — weekly review and /coach
WeeklyReview model (weekStart, content JSON); Sunday 19:00 Paris scheduler; Gemini JSON {title, wins, improve, tip, motivation} from the week's data; template fallback. GET /coach (latest review of the last 7 days + active alerts), GET /coach/reviews/:id, POST /coach/alerts/:id/dismiss.

## Story 20.3: Mobile — Coach card, review screen, notifications
Accueil "Coach" card (review + alerts, dismiss), review screen; local notification Sunday 19:05; alerts learnt on foreground and by expo-background-task (≤ 1 alert notification a day); switches in Réglages → Rappels. Native module → local APK build; install only with Mel's permission.
