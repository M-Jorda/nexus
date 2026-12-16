import type { ApiResponse } from '@nexus/types';
import { apiClient, unwrap } from './client';

// Mel, 2026-10-05 — the PC relays the phone's AI prompts to Claude (Gemini
// standing in there): apps/api/src/routes/ai/json.ts. Claude takes longer
// than the client's default 15 s.
const RELAY_TIMEOUT_MS = 150_000;

export const aiApi = {
  json: async (
    prompt: string,
    system: string,
    schema: object,
    model: 'opus' | 'sonnet',
  ): Promise<{ value: unknown; by: 'claude' | 'gemini' }> =>
    unwrap(
      (
        await apiClient.post<ApiResponse<{ value: unknown; by: 'claude' | 'gemini' }>>(
          '/ai/json',
          { prompt, system, schema, model },
          { timeout: RELAY_TIMEOUT_MS },
        )
      ).data,
    ),
  // Mel, 2026-10-05: with a photo (a dish to estimate).
  vision: async (
    prompt: string,
    system: string,
    schema: object,
    image: { base64: string; mimeType: string },
    model: 'opus' | 'sonnet',
  ): Promise<{ value: unknown; by: 'claude' | 'gemini' }> =>
    unwrap(
      (
        await apiClient.post<ApiResponse<{ value: unknown; by: 'claude' | 'gemini' }>>(
          '/ai/vision',
          { prompt, system, schema, image, model },
          { timeout: RELAY_TIMEOUT_MS },
        )
      ).data,
    ),
};
