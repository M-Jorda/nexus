# Story 17.2: API — AI sorting of notes and dictations

Status: done

## Story

As Mel, I want every note I type or dictate to be filed by the AI into tasks, facts about people and places, and knowledge cards, so that I never file anything by hand.

## Acceptance Criteria

1. A `sort-note` job (sort-queue, RETRY_JOB_OPTIONS) is queued when a note's final text exists: text note created, dictation transcribed, note synced from the phone. Editing a note does not re-sort it (`sortedAt`).
2. Gemini structured output (`responseMimeType: application/json` + `responseSchema`), French system instruction: Mel is the author (never a Person); only what is said; tasks with short infinitive titles; person facts in the third person without the name; places that matter (not a city in passing); notions and coding stumbles (problem / fix / project / school|work context, also for notions).
3. Dates: the prompt carries the note's Paris date and a 14-day calendar to copy from; "avant X" comes back as `before: true` and the code moves the date to the day before (a language model is not trusted with date arithmetic). Invalid date → no date; time without date → dropped.
4. Validation item by item (zod): a malformed item is dropped, the rest kept; lists capped (10 tasks, 20 facts, 5 birthdays, 5 places × 10 facts, 5 cards).
5. People and places are matched in code: accents/case/leading @ ignored; a unique first name matches either way; ambiguity → a new card (never a fact on the wrong person).
6. One transaction: the note is claimed first (`sortedAt` conditional flip — concurrent jobs can't both write), then Items + AiAction rows (French summaries, `set_birthday` with the previous value as snapshot). The note itself is never modified. Quota/5xx → retried; the note stays unsorted until a run succeeds.
7. Tests: unit (parsing, matching, dates) and integration on nexus_test with Gemini mocked.

## Dev Agent Record

### File List
- apps/api/src/services/sort-service.ts (+ test), src/workers/sort-worker.ts (new)
- apps/api/src/services/ai/llm-chat-service.ts (`generateJson`), src/workers/queue-registry.ts (`sortQueue`), src/main.ts
- apps/api/src/services/note-service.ts (+ test), sync-service.ts, src/workers/transcription-worker.ts
- apps/api/tests/integration/routes/sort.test.ts (new), packages/types/src/jobs.ts
- _bmad-output/planning-artifacts/architecture.md

### Completion Notes
- Full API suite 420/420 on nexus_test before the date change (10 sort tests green after it); live row counts unchanged.
- Deployed (api rebuilt). Dry runs against the real Gemini (no DB writes) on realistic dictations: tasks, Julie's fact + birthday, café Lomi with its address, a "closures" notion and a useEffect stumble with its fix — all right. First run exposed "avant jeudi" resolved to Thursday: fixed by moving the arithmetic to code (+ calendar); re-run: avant jeudi → Wed 30, jeudi → Thu 1 Oct, demain 18h → Sat 26 18:00. Also fixed: `normalizeName` stripped "@" before trimming.
- Existing notes are not sorted retroactively (Mel's current notes are tests).
