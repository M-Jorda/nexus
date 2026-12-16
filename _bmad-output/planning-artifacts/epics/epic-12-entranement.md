# Epic 12: Entraînement

Mel can log strength, calisthenics and cardio sessions set by set from his phone during the session, even offline, and follow his progression per exercise on mobile and web. Replaces the summary-per-exercise model of Stories 6.2/6.5 (`ExerciseSet`) — see `sprint-change-proposal-2026-09-23.md` and architecture.md "Training domain".

## Story 12.1: Training domain — Prisma models, exercise catalog, workout API

As Mel,
I want a real training data model with an exercise catalog,
So that every set I perform is stored individually and the same exercise is always the same exercise.

**Acceptance Criteria:**

**Given** the migration runs, when applied,
**Then** `ExerciseSet` is dropped and `Exercise`, `WorkoutExercise`, `WorkoutSet` are created and `WorkoutLog` gains `startedAt`, `endedAt`, `note`, `perceivedEffort` — `infrastructure/scripts/backup.sh` having been run first.

**Given** `GET /api/v1/exercises` is called for a user whose catalog is empty, when it returns,
**Then** the seeded catalog (~50 common exercises, French names, each with a `trackingType`) is created idempotently and returned; calling it again creates no duplicates.

**Given** `POST /api/v1/exercises` with a name already in the user's catalog,
**Then** a `409 EXERCISE_NAME_TAKEN` error is returned.

**Given** `PUT /api/v1/workouts/:id` with the full tree (exercises with positions, each with sets) and `expectedUpdatedAt`,
**When** saved,
**Then** the tree is replaced atomically, returned by `GET /api/v1/workouts/:id`, and a stale `expectedUpdatedAt` yields `409 WORKOUT_CONFLICT`.

**Given** a `WorkoutSet` whose fields don't match its Exercise's `trackingType` (e.g. `distanceM` on a WEIGHT_REPS exercise),
**Then** validation rejects it with `400`.

## Story 12.2: Progression endpoint and dashboard workouts

As Mel,
I want to see how each exercise progresses and see today's session on my dashboard,
So that my training history turns into visible progress.

**Acceptance Criteria:**

**Given** `GET /api/v1/exercises/:id/progress`, when called,
**Then** one point per session is returned using only completed sets: Epley e1RM for WEIGHT_REPS, max reps (with load) for BODYWEIGHT_REPS, max duration for DURATION, best pace for DISTANCE.

**Given** a Workout Log dated today with at least one completed set, when `GET /api/v1/dashboard/summary` is called,
**Then** `workouts.today` lists it with `exerciseCount` and `completedSetCount`; a log with no completed set is not listed.

## Story 12.3: Mobile offline data layer and sync for training

As Mel,
I want my sessions stored on my phone and synced later,
So that I can log a whole session at the gym with no connection.

**Acceptance Criteria:**

**Given** the app updates, when WatermelonDB opens, **Then** a v4→v5 migration drops `exercise_sets` and adds `exercises`, `workout_logs`, `workout_exercises`, `workout_sets` without resetting other tables.

**Given** a session created entirely offline (new exercise + log + exercises + sets), when sync runs,
**Then** `POST /api/v1/sync` applies it parent-first in one pass and every op returns success; replaying the batch is idempotent.

**Given** a `workout_set` op referencing a workout owned by another user, **Then** it is rejected (ownership walked up to `WorkoutLog.userId`).

**Given** the phone is online, when the Workouts segment opens, **Then** the catalog and recent sessions are hydrated from the API into WatermelonDB, so they remain readable offline.

## Story 12.4: Mobile — Santé Hub workouts list and session start

As Mel,
I want to see my past sessions and start a new one or repeat a past one,
So that starting a session at the gym takes one tap.

**Acceptance Criteria:**

**Given** the Entraînement segment of the Santé Hub, when it loads, **Then** sessions are listed newest-first **grouped by week** ("CETTE SEMAINE · n séances"), each row showing name · day · duration · exercise count (distance for cardio-only), with a "+ Nouvelle séance" header CTA and a "Séance en cours · Reprendre" banner while one is unfinished, replacing `WorkoutsPlaceholder` (UX DL-UX-16).

**Given** "+ Nouvelle séance", **Then** a start sheet offers **Vide** or **Refaire…** (recent sessions), and the session starts immediately under an automatic, renamable name "Séance du <date>".

**Given** "Refaire" on a past session, when tapped, **Then** a new Workout Log is created (offline-capable) with the same exercises and set values, all sets uncompleted, and the Active Session opens.

**Given** no sessions exist, **Then** the empty state reads "Aucune séance. Commence ta première." with the "Nouvelle séance" CTA.

## Story 12.5: Mobile — Active session screen

As Mel,
I want a fast, reliable logging screen during my session,
So that logging never gets in the way of training.

**Acceptance Criteria:**

**Given** the Active Session, when an exercise is added via the picker, **Then** set rows show the fields of its tracking type, and each row shows the matching set from the last session containing that exercise as placeholder text — offline.

**Given** a set's check circle is tapped, **Then** the set gets `completedAt`, is saved locally immediately, and the rest timer starts with the exercise's `restSeconds` (default 90 s).

**Given** the rest timer is running, when it reaches zero, **Then** a short sound plays that respects silent mode (no vibration) while the app is in the foreground; the screen is kept awake for the whole session (UX DL-UX-15). *(The background sound via a local notification is deferred — it needs `expo-notifications` and a dev-client rebuild; Mel's decision 2026-09-23.)*

**Given** a DURATION exercise, when the hold stopwatch is started then stopped, **Then** the elapsed seconds fill the set's duration, still editable.

**Given** "Terminer" is tapped, **Then** `endedAt` is set from the session stopwatch, Mel can add a note and perceived effort (1–10), and the session is saved (offline-capable).

**Given** no exercise in the catalog matches the picker search, **Then** "Créer « … »" creates one inline after choosing its tracking type.

## Story 12.6: Mobile — Workout detail/edit and exercise progression

As Mel,
I want to review, correct, or delete a past session and see an exercise's progression,
So that my history stays accurate and motivating.

**Acceptance Criteria:**

**Given** a past session is tapped, **Then** Workout Detail shows exercises and completed sets with **Modifier** (reopens the session editor) and **Supprimer** (confirm dialog) buttons.

**Given** the mobile Dashboard widget stack, **Then** an "Entraînement" widget (addable/removable like the others) offers quick start — "Nouvelle séance" and "Refaire <last session>" — or "Reprendre" while a session is unfinished (UX DL-UX-16).

**Given** an exercise name is tapped, **Then** Exercise Progression shows a chart of the FR-31 metric over time (react-native-svg, same approach as WeightChart) and the per-session history; when offline, the last fetched chart is shown with a "Données de la dernière synchro" label.

## Story 12.7: Web — Workouts views on the new model

As Mel,
I want the web workouts pages to use the same model,
So that I can review and edit my training comfortably on the PC.

**Acceptance Criteria:**

**Given** the Workouts view, **Then** sessions are listed with date, name, exercise count and duration.

**Given** a session detail, when edited, **Then** exercises and sets per tracking type can be added, reordered, edited and deleted, saved through the full-tree `PUT` with `expectedUpdatedAt` (conflict surfaced as a reload prompt).

**Given** an exercise is clicked, **Then** `ExerciseProgressView` renders its progression chart from `GET /exercises/:id/progress`.

**Given** the catalog management panel, **Then** Mel can add, rename, change rest duration of, and archive exercises; archived ones disappear from pickers but stay in history.
