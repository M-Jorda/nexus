---
title: Sprint Change Proposal — Entraînement (Training Log Rework)
date: 2026-09-23
status: approved
approved: 2026-09-23 (Mel)
source: conversation with Mel, 2026-09-23
---

# Sprint Change Proposal: Add "Entraînement" Epic (Epic 12)

## 1. Issue Summary

**Problem statement:** Mel wants to seriously log his training sessions — strength training,
cardio (running, cycling) and calisthenics — primarily on his phone, *during* the session, at
the gym (often without a connection to the PC). NEXUS cannot support this today:

1. **No mobile workout UI exists.** Story 6.6 scoped the Santé Hub to Nutrition only; the
   Workouts segment is still `WorkoutsPlaceholder` (`apps/mobile/app/(tabs)/sante.tsx`).
2. **The data model cannot express a real session.** FR-13's `ExerciseSet` is one row per
   exercise summarising "sets × reps × weight" — it cannot record set-by-set performance
   (8 @ 80 kg, 7 @ 80 kg, 6 @ 75 kg), a cardio session (distance, pace, elevation), weighted or
   assisted calisthenics, or timed holds. Exercise names are free text, so "Squat" and
   "squat barre" are different exercises and no progression can be tracked.
3. **Offline creation of a session is impossible.** The sync protocol knows `exercise_set` but
   not `workout_log`: an offline phone could only add sets to a session that already exists on
   the server.
4. **An FR-13 consequence was never delivered.** FR-13 requires a Workout Log to appear in the
   Dashboard summary for its date; `dashboard-service.ts` has no workout section.

**Issue type:** New requirement from the product owner, combined with a limitation of the
original FR-13 model discovered when scoping it.

**Evidence:** code references above; production database holds **0 `WorkoutLog` and
0 `ExerciseSet` rows** (verified 2026-09-23 via `restore-test.sh` row counts), so the model can
be replaced without any data conversion.

**Decisions already taken with Mel (2026-09-23):**
- Disciplines: strength training, cardio (running/cycling), calisthenics.
- Granularity: set-by-set.
- Primary surface: mobile, during the session, offline-capable.
- In-session aids: rest timer, session stopwatch, hold stopwatch.
- Exercise catalog: pre-seeded with common exercises (French names), user-extensible.
- Scope: part of V1 MVP (FR-13 already is).

## 2. Impact Analysis

### Epic Impact
- **Epic 6 (Nutrition & Sport, done):** Stories 6.2 (Workout API) and 6.5 (Web workout log)
  are superseded by Epic 12 — their model and UI are replaced. No rollback of history: Epic 6
  stays `done`; Epic 12 replaces the workout half in place.
- **Epic 8 (Dashboard, done):** gains a workout section (closes the FR-13 consequence gap) —
  delivered inside Epic 12, not by reopening Epic 8.
- **Epic 10 (Offline & Sync, done):** the sync protocol gains new entity types and drops
  `exercise_set` — delivered inside Epic 12, not by reopening Epic 10.
- **Epic 9 (Idea Graph), Epic 11 (Personnes):** not affected.
- **New Epic 12 (Entraînement):** 7 stories, covering rewritten FR-13 and new FR-30/FR-31.

### Artifact Conflicts
- **PRD:** FR-13 rewritten; new FR-30 (in-session logging aids) and FR-31 (progression);
  glossary updated; FR-25 offline list extended; §5 clarified so that user-started timers are
  not considered "proactive notifications".
- **Architecture:** data model (`ExerciseSet` → `Exercise` + `WorkoutExercise` + `WorkoutSet`),
  sync entity types, WatermelonDB schema v5, API surface, dashboard summary shape.
- **UX:** new mobile surfaces (session list, active session, workout detail, exercise
  progression) and new components (set row, rest timer, stopwatches). Detailed specs deferred
  to a `bmad-ux` pass before Stories 12.4–12.6 (same approach as Epic 11).
- **Infrastructure:** none new. Run `infrastructure/scripts/backup.sh` immediately before
  applying the Story 12.1 migration.

## 3. Recommended Approach

**Selected: Option 1 — Direct Adjustment (new standalone Epic 12), in V1 MVP scope.**

- **Rollback (Option 2): not needed.** The old model is replaced by a forward migration inside
  Story 12.1; there is nothing to revert in git history.
- **MVP review (Option 3): not needed.** FR-13 is already MVP; this makes it genuinely usable.
- **Model replacement, not conversion:** with 0 rows in production, the `ExerciseSet` table is
  dropped and the new tables created; no conversion SQL is written.
- **Sequencing:** Epics 1–11 are all done; Epic 12 is the only open epic and can start immediately.

**Effort:** Medium-high (7 stories, one new mobile interaction surface of real complexity —
the active-session screen). **Risk:** Low-medium — no new technology or service; the only new
patterns are a per-user seeded catalog and local timers. Main risk is UX friction during a real
session, mitigated by the `bmad-ux` pass and by Mel testing on-device at the gym.

## 4. Detailed Change Proposals

### 4.1 PRD — `prds/prd-NEXUS-2026-06-18/prd.md`

**§3 Glossary — replace `Workout Log` and `Exercise Set`:**

OLD:
```
- **Workout Log** — A timestamped session record composed of one or more Exercise Sets.
- **Exercise Set** — A single exercise unit within a Workout Log (name, sets, reps, weight, duration, notes).
```
NEW:
```
- **Exercise** — An entry in Mel's exercise catalog (e.g. "Squat", "Tractions", "Course à pied"),
  with a tracking type that defines what a set records: weight + reps, bodyweight reps (with
  optional added load or assistance), duration (holds), or distance + duration (cardio). The
  catalog is pre-seeded and user-extensible.
- **Workout Log** — A training session on a given date, composed of an ordered list of
  Exercises performed, each with its Sets.
- **Set** — One performed effort of an Exercise within a Workout Log (e.g. 8 reps @ 80 kg,
  a 45 s plank hold, a 5 km run in 27 min). A Set is "completed" once checked off.
```

**§4.4 FR-13 — rewrite:**

OLD:
```
#### FR-13: Workout log
Mel can create a Workout Log for a session and add Exercise Sets with: exercise name, sets, reps, weight, duration, and optional notes.

**Consequences (testable):**
- A Workout Log with at least one Exercise Set appears in the Dashboard summary for its date.
```
NEW:
```
#### FR-13: Workout log (set-by-set)
Mel can create a Workout Log (name, date, optional note and perceived effort 1–10), add
Exercises from his catalog (or create a new one inline), and record each Set individually
according to the Exercise's tracking type: reps + weight (strength), reps with optional added
load or assistance (calisthenics), duration (holds), or distance + duration + optional
elevation (cardio). He can start a new session from scratch or by repeating a past session,
which pre-fills its exercises and sets as not-yet-completed.

**Consequences (testable):**
- Each Set is stored individually; a session may mix strength, calisthenics and cardio.
- Cardio Sets display the computed pace (min/km) and, for cycling, speed (km/h).
- Repeating a session pre-fills the same exercises and set targets; only Sets Mel checks off
  count as performed.
- The catalog ships with common exercises in French; Mel can add, rename, and archive his own.
- A Workout Log with at least one completed Set appears in the Dashboard summary for its date.
- Creating and editing a Workout Log works fully in Offline Mode (FR-25).
```

**§4.4 — new FR-30 and FR-31 (after FR-14):**
```
#### FR-30: In-session logging aids (mobile)
While logging a session on mobile, Mel sees for each Set the performance from the last session
containing that Exercise, can check a Set off in one tap, and has three timers: a rest timer
that starts when a Set is checked off (duration configurable per Exercise), a session stopwatch
from start to finish, and a stopwatch that fills in the duration of a hold Set.

**Consequences (testable):**
- Previous performance is available offline.
- The rest timer signals its end with a vibration, including when the app is in the background.
- Timers survive the screen locking and the app being backgrounded.
- The session duration is stored on the Workout Log when Mel finishes the session.

#### FR-31: Exercise progression
Mel can open any Exercise and see its history and a progression chart over time: estimated
one-rep max (weight + reps), best set in reps (bodyweight), longest hold (duration), or best
pace (cardio).

**Consequences (testable):**
- Only completed Sets count toward progression.
- The chart renders on both web and mobile.
```

**§4.9 FR-25 — amend the list:**

OLD: `All create operations (Notes, Dreams, Meal Entries, Habit check-ins, Events) are available in Offline Mode.`
NEW: `All create operations (Notes, Dreams, Meal Entries, Habit check-ins, Events, Workout Logs and their Sets) are available in Offline Mode.`

**§5 Non-Goals — clarify the notification bullet:**

OLD: `- **Not a notification system**: No scheduled reminders, push alerts, or proactive nudges.`
NEW: `- **Not a notification system**: No scheduled reminders, push alerts, or proactive nudges. A timer Mel starts himself (FR-30 rest timer) may signal its own end — this is an alarm he set, not a proactive notification.`

**§6.1 In Scope — amend:** `- Sport / workout logging` → `- Sport / workout logging — set-by-set, strength + calisthenics + cardio, mobile in-session logging with timers, exercise progression`

### 4.2 Architecture — `architecture.md`

**Data model — replace `ExerciseSet`:**
```
Exercise
├── id, userId, name                       // @@unique([userId, name])
├── trackingType  WEIGHT_REPS | BODYWEIGHT_REPS | DURATION | DISTANCE
├── restSeconds Int?                       // default rest timer for this exercise
├── isSeeded Boolean, archivedAt DateTime?
└── createdAt, updatedAt
// Catalog is per-user rows (not global rows with userId NULL): keeps the unique
// constraint simple and lets Mel rename/archive seeded entries. Seeded lazily and
// idempotently (upsert on userId+name) the first time the catalog is read.

WorkoutLog   (existing, extended)
├── id, userId, date, name
├── startedAt DateTime?, endedAt DateTime? // session stopwatch; duration = endedAt − startedAt
├── note String?, perceivedEffort Int?     // 1–10
└── createdAt, updatedAt

WorkoutExercise
├── id, workoutLogId (cascade), exerciseId (restrict), position Int
├── note String?
└── createdAt, updatedAt

WorkoutSet
├── id, workoutExerciseId (cascade), position Int
├── reps Int?, weightKg Float?             // BODYWEIGHT_REPS: +load / −assistance
├── durationSec Int?, distanceM Float?, elevationM Float?
├── rpe Int?                               // optional, 1–10
├── completedAt DateTime?                  // null = planned (repeated session), not performed
└── createdAt, updatedAt
```
`ExerciseSet` is dropped (0 rows in production as of 2026-09-23).

**Sync protocol — `entityType`:**
OLD: `'note' | 'dream' | 'habit_log' | 'meal_entry' | 'exercise_set' | 'event'` (+ person/mention since Epic 11)
NEW: replace `exercise_set` with `'exercise' | 'workout_log' | 'workout_exercise' | 'workout_set'`.
Ownership checks for `workout_exercise` / `workout_set` walk up to the owning `WorkoutLog.userId`
(same defense as the current `applyExerciseSet`). Ops within one batch are applied parent-first
(exercise → workout_log → workout_exercise → workout_set) so a fully-offline session syncs in one pass.

**WatermelonDB:** schema v4 → v5 migration: drop `exercise_sets`, add `exercises`,
`workout_logs`, `workout_exercises`, `workout_sets`. Mobile reads workout data local-first
(hydrated from the API when online) so previous performance (FR-30) works offline.

**API surface:**
```
GET    /api/v1/exercises                  // lazily seeds the catalog
POST   /api/v1/exercises
PUT    /api/v1/exercises/:id              // rename, trackingType, restSeconds, archive
GET    /api/v1/exercises/:id/progress     // FR-31 series, computed server-side
GET    /api/v1/workouts                   // list, date desc
POST   /api/v1/workouts
GET    /api/v1/workouts/:id               // full tree: exercises + sets
PUT    /api/v1/workouts/:id               // full-tree replace + expectedUpdatedAt (existing CAS pattern)
DELETE /api/v1/workouts/:id
```
Progression metrics: estimated 1RM via Epley (`weight × (1 + reps / 30)`) for WEIGHT_REPS;
max reps (with load noted) for BODYWEIGHT_REPS; max `durationSec` for DURATION; best pace
(`durationSec / distanceM`) for DISTANCE.

**Dashboard summary:** add `workouts: { today: Array<{ id, name, exerciseCount, completedSetCount }> }`.

**Project structure additions:**
```
apps/api/src/routes/exercises/, services/exercise-service.ts, schemas/exercise-schema.ts
apps/api/src/lib/exercise-catalog.ts          // seed list
apps/mobile/app/workouts/[id].tsx              // active session + detail/edit
apps/mobile/app/exercises/[id].tsx             // progression
apps/mobile/src/offline/models/{Exercise,WorkoutLog,WorkoutExercise,WorkoutSet}Model.ts
apps/mobile/src/components/workouts/          // SetRow, RestTimer, Stopwatch, ExercisePicker
apps/web/src/views/ExerciseProgressView.vue
```

### 4.3 UX — `ux-designs/ux-NEXUS-2026-06-18/EXPERIENCE.md`

- **Information Architecture (mobile):** Santé Hub segment "Workouts" → session list;
  new surfaces **Active Session** (full-screen, from "Nouvelle séance" / "Refaire"),
  **Workout Detail** (tap a past session), **Exercise Progression** (tap an exercise name).
- **Component Patterns:** Set row (fields depend on tracking type; previous performance shown
  as placeholder text; check circle reusing the Habit row's check interaction), Rest timer
  (sticky bar, +15 s / skip), Session stopwatch (header), Hold stopwatch (inline start/stop).
- **Key Flows:** new Flow 5 — "Mel logs a gym session offline" (repeat last Push session →
  check sets off → rest timer → finish → synced later).
- Detailed specs (states, spacing, accessibility) produced by a `bmad-ux` pass before 12.4.

### 4.4 Epics — `epics.md`

**FR Coverage Map:**
```
FR-13: Epic 12 — Exercise catalog + WorkoutLog/WorkoutExercise/WorkoutSet API, mobile session logging, web workouts (supersedes Epic 6's model)
FR-30: Epic 12 — Mobile active session: previous performance, rest timer, stopwatches
FR-31: Epic 12 — Progression endpoint, mobile + web progression charts
```
(FR-13's previous Epic 6 line is kept, annotated "superseded by Epic 12".)

**Epic List addition:**
```
### Epic 12: Entraînement
Mel can log strength, calisthenics and cardio sessions set by set from his phone during the
session, even offline, and follow his progression per exercise on mobile and web.
**FRs covered:** FR-13 (rewritten), FR-30, FR-31
```

**New Epic 12 stories:**
```
### Story 12.1: Training domain — Prisma models, exercise catalog, workout API
Replace ExerciseSet with Exercise/WorkoutExercise/WorkoutSet, extend WorkoutLog, seed the
catalog (~50 exercises, FR names), exercises + workouts CRUD (full-tree PUT with CAS).
Run backup.sh before migrating.

### Story 12.2: Progression endpoint and dashboard workouts
GET /exercises/:id/progress (Epley e1RM, max reps, longest hold, best pace), dashboard
summary workouts section (closes the FR-13 dashboard gap).

### Story 12.3: Mobile offline data layer and sync for training
WatermelonDB v5 migration + 4 models, new sync entity types with parent-first ordering and
ownership checks, local-first hydration from the API.

### Story 12.4: Mobile — Santé Hub workouts list and session start
Session list, "Nouvelle séance", "Refaire cette séance" (pre-filled, uncompleted sets).

### Story 12.5: Mobile — Active session screen
Exercise picker (catalog search + inline create), set rows per tracking type, previous
performance, check-off, rest timer, session stopwatch, hold stopwatch, finish (duration,
note, perceived effort). Fully offline.

### Story 12.6: Mobile — Workout detail/edit and exercise progression
Past session detail + edit + delete, exercise progression chart (reusing WeightChart's SVG approach).

### Story 12.7: Web — Workouts views on the new model
Rework WorkoutsView/WorkoutDetailView/forms to exercises + sets, catalog management,
ExerciseProgressView chart.
```
Full Given/When/Then acceptance criteria are produced by `bmad-create-story` for each story.

## 5. Implementation Handoff

**Scope classification: Moderate** — additive epic plus a model replacement, requiring updates
to PRD, architecture, UX and epics plus backlog reorganization; no fundamental replan.

1. **Apply the edits above** to `prd.md`, `architecture.md`, `EXPERIENCE.md`, `epics.md`.
2. **`sprint-status.yaml`:** add `epic-12: backlog` with its 7 stories at `backlog`.
3. **Before Story 12.4:** `bmad-ux` pass for the active-session screen and set-row/timer components.
4. **Before applying the 12.1 migration:** run `infrastructure/scripts/backup.sh`.
5. **Next step:** `bmad-create-story` for Story 12.1.

**Success criteria:** Mel logs a real gym session on his phone offline — repeating a previous
session, checking sets off with the rest timer running — and it syncs to the PC without loss;
the session appears on the dashboard; the exercise's progression chart updates on web and mobile.
Same quality bar as prior epics (dev-story → code-review per story).
