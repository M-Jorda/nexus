# Story 30.3: Objectives and the coach's proposals

Status: review

Requirements: `../planning-artifacts/epics/epic-30-session-screen-sections-objectives.md`, "Story 30.3" — all its
bullets are acceptance criteria. Depends on 30.2 (sections, skill and list modes).

## Design decisions (do not reopen)

- **Data**: `TrainingProfile.objectives?: {id, name, kind: 'skill' | 'mobility', today, target, checkedAt}[]`
  (max 12; `today` / `target` free text or null; `checkedAt` ISO date of the last time `today` was confirmed). It
  lives in `personalInfo.trainingProfile`, so no new table: extend the strict Zod object in
  `apps/api/src/schemas/user-schema.ts` (optional, an older app keeps working and must not erase it).
- **Screen**: "Ce que je veux réussir" in `app/training-profile.tsx`: add, edit, remove.
- **Proposals**: reuse the existing AI path of the training coach (`src/training/coach-ai.ts`,
  `session-planner.ts`, `PlannedSessionSheet.tsx`) — same providers, same offline behaviour, no new service. Input:
  the session's exercises and muscles, the objectives, the profile (including `notes`: pains), the available
  equipment. Output: warm-up, skill work and stretches, validated with Zod; exercise names matched to the existing
  ones before creating any.
- **Where**: "Proposer échauffement / skill / étirements" in the running screen's session plan and on a not-started
  session. A sheet (`KeyboardModal`) lists the three groups; each can be accepted or ignored. **Nothing enters the
  session without an accept.** Accepted items go into the matching section of 30.2.
- **Check-in**: an objective whose `checkedAt` is 21 days old or more shows "Où en es-tu ?" in that sheet, prefilled
  with `today`; saving updates `today` and `checkedAt`, and the next proposal moves to the next step. Never a
  notification, never blocking.
- Pure rules (check-in due, parsing and name matching of the answer) in `@nexus/types`, with Vitest tests in
  `apps/api/src/lib/`.

## Constraints

Same as 30.2: no command against the real database, no commit, UI through `L()` in fr / en / es, `TextField` /
`KeyboardModal`, README updated, typecheck / lint / targeted tests. Do not call a real AI provider from a test.

## Tasks

1. [x] `@nexus/types`: objective type and pure rules (check-in due, Zod parsing and name matching of the answer),
   with Vitest tests in `apps/api/src/lib/`.
2. [x] API: `trainingProfile.objectives` in the user schema; kept when an older app omits it.
3. [x] "Ce que je veux réussir" in the training profile.
4. [x] Coach proposals and check-in sheet, from the session plan and a not-started session (fr / en / es).
5. [x] README.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`).

### Completion Notes

- The API must be updated before the app: the old strict schema refuses `objectives` (not sent while there never
  was one).
- `zod` is now a dependency of `@nexus/types`, bundled into its `dist` (the API image does not copy that package's
  `node_modules`).
- The AI receives the session's exercises (with their part) and muscles, the objectives and the profile. Mel's other
  exercises stay on the phone, where names are matched (case, accents, punctuation, plurals).
- A group is accepted or ignored whole. Accepting into a skipped section un-skips it. Closing the sheet drops the
  proposals.
- A new exercise gets its muscles through the existing classification.
- Not tried on a device and no real AI call made.

### File List

- `packages/types/`: `package.json`, `src/coach-proposals.ts` (new), `src/entities.ts`, `src/index.ts`; `pnpm-lock.yaml`
- `apps/api/src/`: `schemas/user-schema.ts`, `services/user-service.ts` and test, `lib/coach-proposals.test.ts` (new)
- `apps/mobile/`: `training/session-proposals.ts` (new), `components/workouts/CoachProposalSheet.tsx` (new),
  `components/workouts/running/SessionPlan.tsx`, `app/workouts/[id].tsx`, `app/training-profile.tsx`,
  `i18n/{fr,en,es}/sport.ts`
- `README.md`
