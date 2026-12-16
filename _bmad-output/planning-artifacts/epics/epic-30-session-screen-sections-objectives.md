# Epic 30: Training — new session screen, sections, objectives

Mel, 2026-12-08. The running session screen is practical but hard to read: everything mixes, the current set has to
be searched for, an accidental touch scrolls it away, and much of what is shown is not useful during a set.

Chosen mockups (phone, dark theme): [session screens](../ux-designs/ux-NEXUS-2026-12-08-session/chosen.html).
Their exercises and numbers are examples.

Stories are delivered in order; each is usable on its own.

## Story 30.1: The running session screen

As Mel, in the middle of a session, I want the set I am doing to be always at the same place, so that I never have
to search for it.

Scope: the **running** session only. Not started, read-only detail and editing a finished session keep today's screen.
Mobile only: no schema or sync change.

Code today: `apps/mobile/app/workouts/[id].tsx` (1400 lines: put the running view in components under
`src/components/workouts/`), `ExerciseRow.tsx`, `SetRow.tsx`, `SupersetBlock.tsx`, `RestTimerBar.tsx`.

### Layout

- Top: elapsed time, Pause, "Terminer la séance" (discreet); under them a segmented progress bar (one segment per
  exercise or superset) with "Exercice n sur N" — touching it opens the session plan.
- Middle: **one** exercise or **one** superset.
- Bottom: a slot of constant height. Resting: large countdown, −15 s, +15 s, Passer. Otherwise: what comes next.
  Nothing above it moves when the rest starts or ends.

### Single exercise

- Name, ⋯ menu, progression chart button; the coach's advice on one line, unfolding to its reason, "Expliquer" and
  "Ignorer".
- A table `# · kg · reps · ✓` with every set; past and coming sets are plain rows, no frame around the current one.
- The current row alone has − / + around each value; its check is larger.
- Under the table: "+ Série" and last time's sets.
- Muscles move to the ⋯ menu.

### Superset

- "tour n sur N" beside the progress bar label.
- One block per exercise, all of them visible: name and last time, its own pills (one per round), its values for the
  current round and its check.
- The block to do now has an orange border and the − / + buttons.
- Under the blocks, one line: the superset's rests, and its ⋯ menu (save the superset, add an exercise to it).

### Session plan

- "Maintenant": the current exercise with a bar cut into its sets.
- "À venir", then "Fait": small rows.
- Touching a row makes it the current one. Reorder, "+ Exercice ou superset", session rests, last session's coach
  review, session name and times, delete the session, "Terminer la séance".

### Acceptance criteria

1. − / + change reps by 1 and the load by 1 (in the unit shown); touching a number opens the keyboard to type any
   value (decimals included). An empty field starts from last time's value.
2. Checking a set starts the rest (same rules as today: exercise, superset, session transition, EMOM) and moves to the
   next set. The last set of an exercise or superset moves to the next one left to do, with no extra button.
3. Touching a past set (row or pill) allows correcting or unchecking it; the screen then returns to the current set.
4. A single exercise with up to 4 sets and one field pair, and a superset of up to 3 exercises, fit a 390 × 844 screen
   without scrolling. When more does not fit, only the middle part scrolls and it returns to the current set after
   each check.
5. Nothing the screen does today is lost: every action of `ExerciseMenuSheet`, field choice, variants, set clock,
   EMOM, total reps aimed at, assistance, form check, pause, rest surviving leaving the screen, screen kept awake,
   unsaved typing flushed before finishing.
6. UI in French through `L()`; `TextField` / `KeyboardModal` rules; typecheck and lint pass; README updated.

### Cases not drawn (proposed, to confirm on the phone)

| Case | Behaviour |
|---|---|
| Timed exercise | the reps column holds the time; the clock sits on the current row |
| Set variant | small label under the set number, as today |
| EMOM | the bottom slot counts down to the next start |
| More than two fields (distance, elevation…) | no − / +; values are typed |
| Superset where rounds differ per exercise | each block shows its own number of pills |

## Story 30.2: Session sections and saved blocks

As Mel, I want a session split into parts, so that warm-up, skill work and stretching are not mixed with the training.

- Sections, in order: Échauffement, Skill, Séance (default, so existing sessions do not change), Finisher,
  Étirements. They can be renamed and others added.
- The progress bar and the session plan are grouped by section; a section can be skipped.
- Saved blocks per section ("Échauffement haut du corps"), added in one touch, like saved supersets. Warm-up and
  stretches differ from one session to another.
- List mode for warm-up and stretches: a check or a timer chaining the items, without load or reps.
- Skill work: practice time is the only required value; best hold and attempts are optional.
- Warm-up and stretches are left out of records and progression by their **section** (today by name:
  `countsInProgress` in `packages/types/src/training-insights.ts`, kept as the fallback for old sessions). A skill's
  best hold is followed on its own curve.
- Later, if wanted: estimated duration per section.

Changes the Prisma schema, the offline schema and sync: run `sync-guard`.

## Story 30.3: Objectives and the coach's proposals

As Mel, I want to say what I want to achieve (handstand, side split…), so that the coach proposes the right warm-up,
skill work and stretches.

- Training profile (`TrainingProfile`, `app/training-profile.tsx`): a "Ce que je veux réussir" list — name, kind
  (skill or mobility), where I am today, what I aim at.
- The coach proposes, per session: a warm-up fitting its work and the objectives, the skill progression at Mel's
  level, stretches for the muscles worked and for the objectives. It uses the pains noted in the profile.
- Proposals only: nothing enters a session without Mel accepting it.
- From time to time the coach asks where Mel stands, and moves to the next step.

Depends on 30.2.

## Story 30.4: My own photo on an exercise

As Mel, I want to add my own photo to an exercise that has none, so that I can recognise it and see how to do it.

- On the exercise screen (`app/exercises/[id].tsx`, beside `ExerciseDemo`): take a photo or pick one from the
  gallery; replace or remove it.
- Offered when the catalogue (free-exercise-db) has no match. A matched exercise keeps its demonstration photos.
- No AI image generation (Mel, 2026-12-08).
- Same behaviour as the weigh-in progress photos (`apps/mobile/src/offline/photo-repo.ts`): copied into the app's
  documents, shown with or without the PC, copied to the PC when it answers.

Changes the data model and sync: run `sync-guard`. Independent of 30.1–30.3.

## Story 30.5: The session recap

As Mel, after a session or reading it again later, I want to see at a glance whether it was better than last time, so
that I do not have to scroll through every set to find out.

Chosen mockup (Mel, 2026-12-08): [recap](../ux-designs/ux-NEXUS-2026-12-08-recap/chosen.html) — option A of
`options.html`, with option C's comparison on demand. Its numbers are examples.

- Same screen when "Terminer la séance" is touched (it opens instead of closing, in place of today's records alert)
  and when a finished session is opened later.
- Top to bottom: records; one-line verdict against the last session of the same name, with "Voir l'évolution";
  duration, volume, sets and calories, each compared (heart rate with the calories); muscles worked beside the
  coach's review (short, unfolding); one line per exercise or superset with its trend (▲ = ▼), touching it shows its
  sets; effort, note and soreness.
- "Voir l'évolution": one pair of bars per exercise, last time (grey) and today (orange), with the change in percent.
- Warm-up and stretches fold into one line and stay out of the comparisons (30.2 section rules).
- Nothing today's detail shows or does is lost: edit, times, watch session and heart-rate readings, delete.
- No session to compare with (first of its name): no verdict, no arrows, no "Voir l'évolution". A coach review not
  written yet (offline) takes no room.
- Computed on the phone, offline. No schema or sync change.

