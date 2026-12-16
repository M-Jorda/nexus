import type {
  ApiResponse,
  AskNexusAnswer,
  LearningCoverage,
  LearningLibrary,
  LearningToday,
  LearningTopics,
  LessonLang,
  TechLesson,
  TechLessonSummary,
  TechQuiz,
  TechQuizAnswer,
  TechTermEntry,
} from '@nexus/types';
import { apiClient, unwrap } from './client';

// Mel, 2026-09-28 — the evening tech lesson and the Sunday quiz, on the PC.
export const learningApi = {
  today: async (): Promise<LearningToday> =>
    unwrap((await apiClient.get<ApiResponse<LearningToday>>('/learning/today')).data),
  prepare: async (): Promise<void> => {
    unwrap((await apiClient.post<ApiResponse<{ queued: true }>>('/learning/prepare')).data);
  },
  // Mel, 2026-10-10: any concept's lesson, written on the PC in a minute.
  conceptLesson: async (conceptId: string): Promise<void> => {
    unwrap(
      (
        await apiClient.post<ApiResponse<{ queued: true }>>(
          `/learning/concepts/${encodeURIComponent(conceptId)}/lesson`,
        )
      ).data,
    );
  },
  lessons: async (): Promise<TechLessonSummary[]> =>
    unwrap((await apiClient.get<ApiResponse<TechLessonSummary[]>>('/learning/lessons')).data),
  lesson: async (id: string): Promise<TechLesson> =>
    unwrap((await apiClient.get<ApiResponse<TechLesson>>(`/learning/lessons/${id}`)).data),
  quiz: async (): Promise<TechQuiz | null> =>
    unwrap((await apiClient.get<ApiResponse<TechQuiz | null>>('/learning/quiz')).data),
  submitQuiz: async (id: string, answers: TechQuizAnswer[]): Promise<TechQuiz> =>
    unwrap((await apiClient.post<ApiResponse<TechQuiz>>(`/learning/quiz/${id}/answers`, { answers })).data),
  // The Savoir tab.
  library: async (): Promise<LearningLibrary> =>
    unwrap((await apiClient.get<ApiResponse<LearningLibrary>>('/learning/library')).data),
  glossary: async (): Promise<TechTermEntry[]> =>
    unwrap((await apiClient.get<ApiResponse<TechTermEntry[]>>('/learning/glossary')).data),
  topics: async (): Promise<LearningTopics> =>
    unwrap((await apiClient.get<ApiResponse<LearningTopics>>('/learning/topics')).data),
  createTopic: async (title: string): Promise<{ id: string; title: string; month: string }> =>
    unwrap(
      (await apiClient.post<ApiResponse<{ id: string; title: string; month: string }>>('/learning/topics', { title }))
        .data,
    ),
  ask: async (question: string, lang: LessonLang): Promise<AskNexusAnswer> =>
    unwrap(
      (await apiClient.post<ApiResponse<AskNexusAnswer>>('/learning/ask', { question, lang }, { timeout: 120_000 }))
        .data,
    ),
  startInterview: async (): Promise<TechQuiz> =>
    unwrap((await apiClient.post<ApiResponse<TechQuiz>>('/learning/interview', undefined, { timeout: 120_000 })).data),
  coverage: async (): Promise<LearningCoverage> =>
    unwrap((await apiClient.get<ApiResponse<LearningCoverage>>('/learning/coverage')).data),
};
