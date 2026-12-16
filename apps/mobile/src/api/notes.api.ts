import type { ApiResponse, Note } from '@nexus/types';
import { apiClient, unwrap } from './client';
import { getAudioExtension } from '../lib/audio-file';

export async function get(id: string): Promise<Note> {
  const res = await apiClient.get<ApiResponse<Note>>(`/notes/${id}`);
  return unwrap(res.data);
}

// Field order matters: the API route (apps/api/src/routes/ai/transcribe.ts)
// reads `noteId` from the multipart stream's fields, which Fastify's parser
// only guarantees populated for fields that arrived before the file part —
// `noteId` MUST be appended before the audio file.
export async function transcribe(noteId: string, audioUri: string, forApp = false): Promise<void> {
  const formData = new FormData();
  formData.append('noteId', noteId);
  // Mel, 2026-10-12: a dictation for the app (« Pour NEXUS »), before the file too.
  if (forApp) formData.append('forApp', '1');
  // React Native's FormData accepts this `{ uri, name, type }` shape in
  // place of a Blob — axios forwards it as-is to the native multipart
  // encoder, which streams directly from the file at `uri`.
  const extension = getAudioExtension(audioUri);
  formData.append('audio', {
    uri: audioUri,
    name: `recording${extension}`,
    type: `audio/${extension.slice(1)}`,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any);
  const res = await apiClient.post<ApiResponse<{ noteId: string; status: string }>>('/ai/transcribe', formData);
  unwrap(res.data);
}
