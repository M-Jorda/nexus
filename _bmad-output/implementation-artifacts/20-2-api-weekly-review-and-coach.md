# Story 20.2: API — weekly review and /coach

Status: done

## Acceptance Criteria
1. WeeklyReview (weekStart Monday, content JSON); Sunday 19:00 Paris; once per week; Gemini JSON {title, wins 1–3, improve, tip, motivation} from the week's meals, workouts, sleep/steps, weigh-ins (8-week trend), notes and tasks done (stats stored); template review when Gemini fails.
2. GET /coach (review of the last 7 days + undismissed alerts of the last 14 days), GET /coach/reviews/:id, POST /coach/alerts/:id/dismiss; user-scoped.

## Dev Agent Record
### File List
- apps/api/src/services/coach-service.ts, src/routes/coach/index.ts, src/app.ts
### Completion Notes
- Tested with the week of 21–27 Sept (review created once, stats from the data).
