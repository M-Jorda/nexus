import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { effectiveFamiliarity, lessonStreak } from '@nexus/types';
import type {
  LearningLibrary,
  Familiarity,
  LearningToday,
  LessonLang,
  TechLesson,
  TechLessonSummary,
  TechQuizAnswer,
  TechTermEntry,
} from '@nexus/types';
import { learningApi } from '../api/learning.api';
import { lessonStore } from '../lib/lesson-store';
import { normalizeLesson } from '../lib/lesson-shape';
import { answerFlash, flashQuestions } from '../lib/flash-question';
import { routed } from '../ai/ai-route';
import { askFromLessons } from '../ai/ask-from-lessons';
import { localDayKey } from '../lib/void-day';
import { shouldAttemptNetwork } from '../offline/reachability';
import { markLessonRead, pendingReads, type LessonTag } from '../offline/learning-repo';

// Story 26.5: a lesson read on the phone and not sent yet reads as read,
// whatever the PC's copy says — and as tagged (Mel, 2026-09-30).
async function withLocalReads<T extends { id: string; readAt: string | null; familiarity?: Familiarity | null }>(
  items: T[],
): Promise<T[]> {
  const pending = await pendingReads().catch(() => new Map<string, LessonTag | null>());
  if (pending.size === 0) return items;
  const now = new Date().toISOString();
  return items.map((item) => {
    if (!pending.has(item.id)) return item;
    const tag = pending.get(item.id);
    return {
      ...item,
      readAt: item.readAt ?? now,
      ...(tag ? { familiarity: tag.familiarity } : {}),
      ...(tag?.score && 'eveningScore' in item ? { eveningScore: tag.score } : {}),
    };
  });
}
import { STALE, useHasPc } from './useMemoire';

// Mel, 2026-09-28 — the evening tech lesson and the Sunday quiz. Every lesson
// that reaches the phone is kept in lessonStore, readable away from the PC;
// the quiz and the rest stay online.
const KEY = ['learning'];

// Mel, 2026-10-05 — away from the PC, the evening screen is rebuilt from what
// the phone keeps, by the PC's own rule (today.ts): today's lessons — the
// saved screen's, those listed, those written ahead — and the first one not
// finished, else the latest; finished here counts at once. Same screen
// online and offline.
async function offlineToday(saved: LearningToday): Promise<LearningToday> {
  const today = localDayKey();
  const upcoming = (saved.upcoming ?? []).map(normalizeLesson);
  // The saved list is newest first: oldest first here, as on the PC.
  const listed = ((await lessonStore.readLessons().catch(() => null)) ?? [])
    .filter((item) => item.date === today)
    .reverse();
  const fromFiles = await Promise.all(listed.map((item) => lessonStore.readLesson(item.id).catch(() => null)));
  const byId = new Map<string, TechLesson>();
  const candidates = [
    ...(saved.lesson ? [normalizeLesson(saved.lesson)] : []),
    ...fromFiles.filter((lesson): lesson is TechLesson => lesson !== null).map(normalizeLesson),
    ...upcoming,
  ];
  for (const lesson of candidates) if (lesson.date === today && !byId.has(lesson.id)) byId.set(lesson.id, lesson);
  const ofToday = await withLocalReads([...byId.values()]);
  const counted = ofToday.filter((lesson) => lesson.familiarity !== 'known');
  const shown =
    counted.find((lesson) => lesson.familiarity === null) ??
    ofToday[ofToday.length - 1] ??
    (saved.lesson ? (await withLocalReads([normalizeLesson(saved.lesson)]))[0]! : null);
  return {
    ...saved,
    lesson: shown,
    isToday: shown?.date === today,
    remainingToday: saved.lesson?.date === today ? saved.remainingToday : 0,
    upcoming: upcoming.filter((lesson) => lesson.date > today),
  };
}

// Network first, and every lesson that reaches the phone stays there (the
// days ahead too); away from the PC, offlineToday().
export function useLearningToday() {
  return useQuery({
    queryKey: [...KEY, 'today'],
    queryFn: async (): Promise<LearningToday> => {
      if (shouldAttemptNetwork()) {
        try {
          const remote = await learningApi.today();
          const lesson = remote.lesson ? (await withLocalReads([normalizeLesson(remote.lesson)]))[0]! : null;
          const today = { ...remote, lesson, upcoming: (remote.upcoming ?? []).map(normalizeLesson) };
          await lessonStore.saveToday(today).catch(() => undefined);
          for (const kept of [...(lesson ? [lesson] : []), ...today.upcoming]) {
            await lessonStore.saveLesson(kept).catch(() => undefined);
          }
          return today;
        } catch {
          // Fall back to the saved copy below.
        }
      }
      const saved = await lessonStore.readToday();
      if (!saved) throw new Error('Lesson not available offline');
      return offlineToday(saved);
    },
    staleTime: STALE,
  });
}

export function useLessons() {
  return useQuery({
    queryKey: [...KEY, 'lessons'],
    queryFn: async (): Promise<TechLessonSummary[]> => {
      if (shouldAttemptNetwork()) {
        try {
          const lessons = await withLocalReads(await learningApi.lessons());
          await lessonStore.saveLessons(lessons).catch(() => undefined);
          // The ones listed but not yet on the phone, in the background.
          void saveMissingLessons(lessons.map((lesson) => lesson.id));
          return lessons;
        } catch {
          // Fall back to the saved copy below.
        }
      }
      // Away from the PC: the saved list, plus the lessons written ahead
      // whose day has come; finished here reads as finished.
      const today = localDayKey();
      const saved = (await lessonStore.readLessons()) ?? [];
      const ahead = ((await lessonStore.readToday().catch(() => null))?.upcoming ?? [])
        .map(normalizeLesson)
        .filter((lesson) => lesson.date <= today && !saved.some((item) => item.id === lesson.id))
        .map(
          (lesson): TechLessonSummary => ({
            id: lesson.id,
            conceptId: lesson.conceptId,
            conceptTitle: lesson.conceptTitle,
            date: lesson.date,
            level: lesson.level,
            readAt: lesson.readAt,
            title: lesson.en.title,
            familiarity: lesson.familiarity,
          }),
        )
        .reverse();
      return withLocalReads([...ahead, ...saved]);
    },
    staleTime: STALE,
  });
}

// Mel, 2026-10-05 — evenings in a row with a lesson finished; a lesson
// finished here counts at once (offline too).
export function useLessonStreak(): number {
  const { data } = useLessons();
  return lessonStreak(data ?? [], localDayKey());
}

// Downloads, one by one, the lessons not yet on the phone; stops when the PC
// goes away. Returns how many of `ids` are on the phone.
async function saveMissingLessons(
  ids: string[],
  onProgress: (saved: number) => void = () => undefined,
  cancelled: () => boolean = () => false,
): Promise<number> {
  const have = await lessonStore.savedIds();
  let count = ids.filter((id) => have.has(id)).length;
  onProgress(count);
  for (const id of ids) {
    if (cancelled() || !shouldAttemptNetwork()) break;
    if (have.has(id)) continue;
    try {
      await lessonStore.saveLesson(await learningApi.lesson(id));
      count += 1;
      if (!cancelled()) onProgress(count);
    } catch {
      break;
    }
  }
  return count;
}

// Network first (and saved for later), else the copy on the phone.
export function useLesson(id: string) {
  return useQuery({
    queryKey: [...KEY, 'lesson', id],
    queryFn: async (): Promise<TechLesson> => {
      if (shouldAttemptNetwork()) {
        try {
          const [lesson] = await withLocalReads([normalizeLesson(await learningApi.lesson(id))]);
          await lessonStore.saveLesson(lesson!).catch(() => undefined);
          return lesson!;
        } catch {
          // Fall back to the saved copy below.
        }
      }
      const saved = await lessonStore.readLesson(id);
      if (!saved) throw new Error('Lesson not available offline');
      return (await withLocalReads([normalizeLesson(saved)]))[0]!;
    },
    enabled: id.length > 0,
    staleTime: STALE,
  });
}

// Mel, 2026-09-28 — the Savoir tab: the library (every topic, concept and
// lesson) and the glossary, both kept on the phone for offline reading.
export function useLibrary() {
  return useQuery({
    queryKey: [...KEY, 'library'],
    queryFn: async (): Promise<LearningLibrary> => {
      if (shouldAttemptNetwork()) {
        try {
          const library = await withLocalReadsInLibrary(await learningApi.library());
          await lessonStore.saveLibrary(library).catch(() => undefined);
          return library;
        } catch {
          // Fall back to the saved copy.
        }
      }
      const saved = await lessonStore.readLibrary();
      if (!saved) throw new Error('Library not available offline');
      return withLocalReadsInLibrary(saved);
    },
    staleTime: STALE,
  });
}

// A lesson finished on the phone reads as finished in the library too.
async function withLocalReadsInLibrary(library: LearningLibrary): Promise<LearningLibrary> {
  if ((await pendingReads().catch(() => new Map())).size === 0) return library;
  const topics = await Promise.all(
    library.topics.map(async (topic) => ({
      ...topic,
      concepts: await Promise.all(
        topic.concepts.map(async (concept) => ({ ...concept, lessons: await withLocalReads(concept.lessons) })),
      ),
    })),
  );
  return { ...library, topics };
}

export function useGlossary() {
  return useQuery({
    queryKey: [...KEY, 'glossary'],
    queryFn: async (): Promise<TechTermEntry[]> => {
      if (shouldAttemptNetwork()) {
        try {
          const terms = await learningApi.glossary();
          await lessonStore.saveGlossary(terms).catch(() => undefined);
          return terms;
        } catch {
          // Fall back to the saved copy.
        }
      }
      return (await lessonStore.readGlossary()) ?? [];
    },
    staleTime: STALE,
  });
}

// Downloads, one by one, the library's lessons not yet on the phone.
export function useOfflineLessons(library: LearningLibrary | undefined) {
  const [saved, setSaved] = useState(0);
  useEffect(() => {
    if (!library) return undefined;
    let cancelled = false;
    const ids = library.topics.flatMap((topic) =>
      topic.concepts.flatMap((concept) => concept.lessons.map((l) => l.id)),
    );
    void saveMissingLessons(ids, setSaved, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [library]);
  return saved;
}

export function useTopics() {
  const hasPc = useHasPc();
  return useQuery({ queryKey: [...KEY, 'topics'], queryFn: learningApi.topics, enabled: hasPc, staleTime: STALE });
}

export function useCreateTopic() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: learningApi.createTopic,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

// Mel, 2026-10-05 — the PC (Claude reads the code) when reachable, else
// Gemini from the lessons on the phone; says who answered.
export function useAskNexus() {
  return useMutation({
    mutationFn: async ({ question, lang }: { question: string; lang: LessonLang }) => {
      const { value, by } = await routed(
        () => learningApi.ask(question, lang),
        () => askFromLessons(question, lang),
      );
      return { ...value, by };
    },
  });
}

export function useStartInterview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: learningApi.startInterview,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

export function useCoverage() {
  const hasPc = useHasPc();
  return useQuery({ queryKey: [...KEY, 'coverage'], queryFn: learningApi.coverage, enabled: hasPc, staleTime: STALE });
}

export function useQuiz() {
  const hasPc = useHasPc();
  return useQuery({ queryKey: [...KEY, 'quiz'], queryFn: learningApi.quiz, enabled: hasPc, staleTime: STALE });
}

function useInvalidateLearning() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: KEY });
}

export function useMarkLessonRead() {
  const invalidate = useInvalidateLearning();
  return useMutation({ mutationFn: (id: string) => markLessonRead(id), onSuccess: invalidate });
}

// Mel, 2026-09-30 — the evening tag; "known" brings a new concept, written
// on the PC in about a minute once the tag reaches it. Mel, 2026-10-05 — a
// "known" the QCM contradicts is recorded as "some".
export function useTagLesson() {
  const invalidate = useInvalidateLearning();
  return useMutation({
    mutationFn: ({ id, tag }: { id: string; tag: LessonTag }) =>
      markLessonRead(id, { ...tag, familiarity: effectiveFamiliarity(tag.familiarity, tag.score) }),
    onSuccess: invalidate,
  });
}

// Mel, 2026-10-05 — the flash question of the day (13:00): chosen on the
// phone, answered on the phone.
export const FLASH_HOUR = 13;

export function useFlashQuestion() {
  const today = localDayKey();
  return useQuery({
    queryKey: [...KEY, 'flash', today],
    queryFn: async () => (await flashQuestions([today]))[0] ?? null,
    staleTime: STALE,
  });
}

export function useAnswerFlash() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ date, picked }: { date: string; picked: number }) => answerFlash(date, picked),
    // The card, and the 13:00 notification if it hasn't rung yet.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: [...KEY, 'flash'] }),
        queryClient.invalidateQueries({ queryKey: [...KEY, 'flash-reminders'] }),
      ]),
  });
}

// Mel, 2026-10-05 — the lesson test decides: its verdict is recorded like
// the evening tag (queued for the PC, offline too), without a QCM score.
export function useRecordTest() {
  const invalidate = useInvalidateLearning();
  return useMutation({
    mutationFn: ({ id, familiarity }: { id: string; familiarity: Familiarity }) =>
      markLessonRead(id, { familiarity, score: null }),
    onSuccess: invalidate,
  });
}

// Queued on the PC (Gemini takes 30–60 s): the screen re-reads a bit later.
export function usePrepareLesson() {
  return useMutation({ mutationFn: learningApi.prepare });
}

export function useSubmitQuiz() {
  const invalidate = useInvalidateLearning();
  return useMutation({
    mutationFn: ({ id, answers }: { id: string; answers: TechQuizAnswer[] }) => learningApi.submitQuiz(id, answers),
    onSuccess: invalidate,
  });
}
