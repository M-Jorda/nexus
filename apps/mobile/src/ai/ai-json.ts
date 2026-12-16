import { personalize } from '@nexus/types';
import { aiApi } from '../api/ai.api';
import { myFirstName } from '../lib/user-name';
import { routed } from './ai-route';
import { L } from '../i18n';
import { geminiJson, geminiJsonWithImage } from './gemini-direct';

// Mel, 2026-10-05 — one structured AI answer, wherever it comes from: the PC
// (Claude, or Gemini standing in there) when reachable, else Gemini asked by
// the phone. `by` is who actually answered.
export type AiAnswerer = 'claude' | 'gemini-pc' | 'gemini';

export interface AiAnswer<T> {
  value: T;
  by: AiAnswerer;
}

export const ANSWERED_BY: Record<AiAnswerer, string> = {
  claude: 'Claude',
  // Read when shown, in the language in use.
  get 'gemini-pc'() {
    return L().socle.aiAnswer.viaPc;
  },
  gemini: 'Gemini',
};

export async function aiJson(
  prompt: string,
  system: string,
  schema: object,
  model: 'opus' | 'sonnet' = 'sonnet',
): Promise<AiAnswer<unknown>> {
  // The instructions name the user (written for Mel: @nexus/types prompt-name.ts).
  system = personalize(system, await myFirstName());
  const { value, by } = await routed<{ value: unknown; by: AiAnswerer }>(
    async () => {
      const reply = await aiApi.json(prompt, system, schema, model);
      return { value: reply.value, by: reply.by === 'claude' ? 'claude' : 'gemini-pc' };
    },
    async () => ({ value: await geminiJson(prompt, system, schema, { temperature: 0.4 }), by: 'gemini' }),
  );
  return { value: value.value, by: by === 'server' ? value.by : 'gemini' };
}

// Mel, 2026-10-05 — the same with a photo: Claude reads it through the PC,
// else Gemini from the phone.
export async function aiVisionJson(
  prompt: string,
  system: string,
  schema: object,
  image: { base64: string; mimeType: string },
  model: 'opus' | 'sonnet' = 'sonnet',
): Promise<AiAnswer<unknown>> {
  // The instructions name the user (written for Mel: @nexus/types prompt-name.ts).
  system = personalize(system, await myFirstName());
  const { value, by } = await routed<{ value: unknown; by: AiAnswerer }>(
    async () => {
      const reply = await aiApi.vision(prompt, system, schema, image, model);
      return { value: reply.value, by: reply.by === 'claude' ? 'claude' : 'gemini-pc' };
    },
    async () => ({ value: await geminiJsonWithImage(prompt, system, schema, image), by: 'gemini' }),
  );
  return { value: value.value, by: by === 'server' ? value.by : 'gemini' };
}
