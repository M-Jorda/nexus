# Story 28.1: Dictation queue

Status: done

Epic 28 (local-first — AI as a queue).

## Finding
The queue already existed: a dictation away from the PC is a local voice note with its audio (Story 26.6's
engine sends it; the PC transcribes and sorts it, the pull brings the text, tags and filed items back), and an
examen or learning dictated with it waits for its note (PARENT_NOT_FOUND, retried). What was missing: seeing it.

## Acceptance criteria
1. The notes list says what a note waits for: "En attente du PC" (not sent yet), "À trier" (sent, not sorted by
   the PC's AI yet — only for a note under a day old: the 6 notes written before the sort existed never were).
2. The phone keeps when a note was sorted (WatermelonDB v16 `notes.sorted_at`, from the pull and the
   transcription re-read).

## Done
- WatermelonDB v16 (checked: 31 tables, no duplicate column, migrations equal to the schema); `Note.pendingSync`
  (phone only, optional); NotesPane's meta line. tsc + local Android bundle OK.
