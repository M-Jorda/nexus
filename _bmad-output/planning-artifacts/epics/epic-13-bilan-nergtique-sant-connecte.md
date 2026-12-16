# Epic 13: Bilan énergétique & santé connectée

Added 2026-09-24 at Mel's request (no correct-course session: Mel asked not to be interrupted; decisions taken in chat — estimate with recalibration, Health Connect via an EAS build, Xiaomi/Amazfit watch through Mi Fitness / Zepp).

Goal: estimate Mel's weight day by day from what NEXUS knows (profile, weigh-ins, meals, workouts, watch activity), learning the real daily expenditure from the weigh-ins; and bring the watch's activity in through Android Health Connect.

## Story 13.1: API — daily activity and energy-balance estimate

As Mel, I want the server to combine my profile, weigh-ins, meals, workouts and watch activity into a daily energy balance and an estimated weight, so that I can see where my weight is heading between weigh-ins.

**Acceptance Criteria:**

**Given** the phone pushes daily activity (steps, active kcal, resting heart rate, sleep minutes) and scale weigh-ins, **Then** they are upserted per day (weigh-ins never duplicate a manual one of the same day).

**Given** a profile with height, sex and date of birth, **Then** `GET /energy/estimate` returns per day: intake, resting expenditure (Mifflin-St Jeor), activity expenditure (watch active kcal, else workouts), total expenditure, measured and estimated weight, and a recalibrated daily expenditure learned from the weigh-in trend vs logged intake.

**Given** a missing profile field or too little data, **Then** the response says what is missing instead of inventing numbers.

## Story 13.2: Mobile — Health Connect

As Mel, I want NEXUS to read my watch's data from Health Connect, so that steps, active calories, heart rate, sleep and scale weigh-ins arrive without typing.

**Acceptance Criteria:** config plugin + minSdk 26; a "Santé connectée" settings entry requesting read permissions; the last 14 days aggregated per day and pushed to 13.1's endpoint on each sync; Health Connect missing/unavailable handled.

## Story 13.3: Estimated weight on mobile and web

As Mel, I want to see my estimated weight next to my weigh-ins and my real daily expenditure, so that the numbers are useful day to day.

**Acceptance Criteria:** the weight chart shows the estimate (dashed) and today's value; "Dépense réelle estimée : X kcal/j" with how it was obtained; a "Complète ton profil" prompt when data is missing.
