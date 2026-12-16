import * as notesApi from '../api/notes.api';
import { aiActions as aiActionsApi } from '../api/memoire.api';

// Mel, 2026-09-25: "rappelle-moi dans 5 min" gave no reminder — the screen
// closed NEXUS before the AI had filed the task, so nothing scheduled it.
// Wait (bounded) for the note to be transcribed and sorted, and say what
// was filed (null: not in time). Shared by the dictation and the examen.
const FILING_POLL_MS = 1500;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function waitForFiling(noteId: string, timeoutMs = 20_000): Promise<string[] | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await wait(FILING_POLL_MS);
    try {
      const note = await notesApi.get(noteId);
      if (!note.pendingTranscription && note.sortedAt) {
        const actions = await aiActionsApi.list();
        return actions.filter((action) => action.sourceNoteId === noteId).map((action) => action.summary);
      }
    } catch {
      // Keep waiting until the deadline.
    }
  }
  return null;
}
