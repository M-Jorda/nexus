import type { ApiResponse, WeekSummary } from '@nexus/types';
import { apiClient, unwrap } from './client';

// Mel, 2026-10-06 — the journal's AI on the PC (Claude first, Gemini there
// when Claude can't); away from it the phone asks Gemini itself (Mel,
// 2026-10-12: src/ai/journal-here.ts). Claude takes from 30 s to 2 min.
const SLOW = { timeout: 180_000 };

export type { WeekSummary };

export const journalApi = {
  prompts: async (date: string): Promise<{ theme: string; intro: boolean; questions: string[] }> =>
    unwrap(
      (
        await apiClient.post<ApiResponse<{ theme: string; intro: boolean; questions: string[] }>>(
          '/journal/prompts',
          { date },
          SLOW,
        )
      ).data,
    ),
  weeks: async (): Promise<Array<{ weekStart: string; summary: WeekSummary }>> =>
    unwrap(
      (await apiClient.get<ApiResponse<Array<{ weekStart: string; summary: WeekSummary }>>>('/journal/weeks')).data,
    ),
  summarize: async (weekStart: string): Promise<WeekSummary> =>
    unwrap(
      (
        await apiClient.post<ApiResponse<{ weekStart: string; summary: WeekSummary }>>(
          '/journal/weeks',
          { weekStart },
          SLOW,
        )
      ).data,
    ).summary,
  profile: async (): Promise<{ content: string; updatedAt: string } | null> =>
    unwrap((await apiClient.get<ApiResponse<{ content: string; updatedAt: string } | null>>('/journal/profile')).data),
  saveProfile: async (content: string): Promise<void> => {
    unwrap((await apiClient.put<ApiResponse<unknown>>('/journal/profile', { content })).data);
  },
  refreshProfile: async (): Promise<string> =>
    unwrap((await apiClient.post<ApiResponse<{ content: string }>>('/journal/profile/refresh', {}, SLOW)).data).content,
};
