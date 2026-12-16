// SDK 54+: the classic functions live in /legacy.
import * as FileSystem from 'expo-file-system/legacy';
import * as notesApi from '../api/notes.api';
import { createVoiceNoteOffline } from '../hooks/useNotes';
import { addUploadedVoiceNote, createNote } from '../offline/notes-repo';
import { newId } from '../offline/id';
import { shouldAttemptNetwork } from '../offline/reachability';
import { isDeviceOnline } from '../offline/network-monitor';
import { hasGeminiKey } from '../ai/ai-route';
import { geminiTranscribe } from '../ai/gemini-direct';
import { getAudioExtension } from './audio-file';
import { applyDictionary } from './dictionary';

// The phone records AAC in MP4 (.m4a), the dictation screen a WAV.
const AUDIO_MIME: Record<string, string> = {
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.aac': 'audio/aac',
  '.wav': 'audio/wav',
};

// Mel, 2026-10-06 — the PC away but internet at hand: Gemini, with Mel's
// key, transcribes on the phone. null when it can't (no network, no key,
// an error, nothing said): the recording then waits for the PC as before.
export async function transcribeHere(uri: string): Promise<string | null> {
  const mimeType = AUDIO_MIME[getAudioExtension(uri).toLowerCase()];
  if (!mimeType || !isDeviceOnline() || !(await hasGeminiKey())) return null;
  try {
    const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
    const text = await applyDictionary(await geminiTranscribe({ base64, mimeType }));
    return text || null;
  } catch {
    return null;
  }
}

// Story 3.3 AC2/AC3, shared since Story 17.6 by the capture sheet and the
// dictation screen: upload for transcription when the PC is reachable,
// otherwise (or when the upload fails) Gemini from the phone, else queue the
// recording locally — never lose it.
//
// The id is generated once and reused for both paths (deferred-work.md: two
// ids let a client-side failure after a real server-side success — a timeout
// right after the upload completed — create a duplicate note). With one id,
// the offline row's eventual /sync upserts onto the very note /ai/transcribe
// may already have created (sync-service.ts::applyVoiceNote).
export async function saveVoiceRecording(
  uri: string,
  // The phone's own transcript (dictation away from the PC): the queued
  // note shows it until Gemini's replaces it.
  provisionalText = '',
  // Mel, 2026-10-12: a dictation the app asked for (the Vent), filed
  // « Pour NEXUS » whichever way it goes.
  forApp = false,
): Promise<{ outcome: 'uploaded' | 'transcribed' | 'queued'; noteId: string; text?: string }> {
  const id = newId();
  if (shouldAttemptNetwork()) {
    try {
      await notesApi.transcribe(id, uri, forApp);
      // The server has its own copy now; the local file would otherwise sit
      // in the document directory forever (the offline path's copy is
      // cleaned by local-sync.ts once sent). Best-effort: a cleanup failure
      // must never send an uploaded note down the offline path.
      await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
      // Story 26.6: shown at once in the (local) notes list.
      await addUploadedVoiceNote(id, provisionalText, forApp).catch(() => undefined);
      return { outcome: 'uploaded', noteId: id };
    } catch {
      // Fall through to the offline queue below.
    }
  }
  // A plain text note from here: it goes to the PC with the next sync, where
  // the AI tags and files it like a typed one.
  const text = await transcribeHere(uri);
  if (text) {
    await createNote(text, id, forApp);
    await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
    return { outcome: 'transcribed', noteId: id, text };
  }
  await createVoiceNoteOffline(uri, id, provisionalText, forApp);
  return { outcome: 'queued', noteId: id };
}
