import { apiClient, unwrap } from './client';
import type { ApiResponse } from '@nexus/types';

// Mel, 2026-11-06 — Savoir's audios, on the PC (apps/api/src/routes/audio):
// one section per folder; `url` is a link signed for 12 h, relative to the
// server.
export interface AudioTrack {
  id: string;
  title: string;
  size: number;
  url: string;
}

export interface AudioSection {
  name: string | null;
  tracks: AudioTrack[];
}

export async function listAudio(): Promise<AudioSection[]> {
  const res = await apiClient.get<ApiResponse<{ sections: AudioSection[] }>>('/audio');
  return unwrap(res.data).sections;
}
