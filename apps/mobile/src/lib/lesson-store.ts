// SDK 54+: the classic functions live in /legacy.
import * as FileSystem from 'expo-file-system/legacy';
import type { LearningLibrary, LearningToday, TechLesson, TechLessonSummary, TechTermEntry } from '@nexus/types';

// Mel, 2026-09-28 — every lesson readable away from the PC: one JSON file per
// lesson (written once, read on demand — a few KB each), plus the library,
// the glossary, the evening screen and its list, in the app's documents.
const DIR = `${FileSystem.documentDirectory}lessons/`;
const LIBRARY = `${DIR}library.json`;
const GLOSSARY = `${DIR}glossary.json`;
const TODAY = `${DIR}today.json`;
const LESSONS = `${DIR}lessons.json`;
// Mel, 2026-10-05 — the day's flash question, chosen once per day.
const FLASH = `${DIR}flash.json`;

export interface FlashPlan {
  lessonId: string;
  questionId: string;
  // The choice made, once answered.
  picked: number | null;
}

async function ensureDir(): Promise<void> {
  const info = await FileSystem.getInfoAsync(DIR);
  if (!info.exists) await FileSystem.makeDirectoryAsync(DIR, { intermediates: true });
}

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await FileSystem.readAsStringAsync(file)) as T;
  } catch {
    return null;
  }
}

async function writeJson(file: string, value: unknown): Promise<void> {
  await ensureDir();
  await FileSystem.writeAsStringAsync(file, JSON.stringify(value));
}

const lessonFile = (id: string) => `${DIR}${id.replace(/[^a-zA-Z0-9-]/g, '')}.json`;

export const lessonStore = {
  saveLesson: (lesson: TechLesson) => writeJson(lessonFile(lesson.id), lesson),
  readLesson: (id: string) => readJson<TechLesson>(lessonFile(id)),
  saveLibrary: (library: LearningLibrary) => writeJson(LIBRARY, library),
  readLibrary: () => readJson<LearningLibrary>(LIBRARY),
  saveGlossary: (terms: TechTermEntry[]) => writeJson(GLOSSARY, terms),
  readGlossary: () => readJson<TechTermEntry[]>(GLOSSARY),
  saveToday: (today: LearningToday) => writeJson(TODAY, today),
  readToday: () => readJson<LearningToday>(TODAY),
  saveLessons: (lessons: TechLessonSummary[]) => writeJson(LESSONS, lessons),
  readLessons: () => readJson<TechLessonSummary[]>(LESSONS),
  // By day key ("YYYY-MM-DD").
  saveFlash: (plans: Record<string, FlashPlan>) => writeJson(FLASH, plans),
  readFlash: () => readJson<Record<string, FlashPlan>>(FLASH),
  async savedIds(): Promise<Set<string>> {
    try {
      const names = await FileSystem.readDirectoryAsync(DIR);
      return new Set(names.filter((name) => /^[a-f0-9-]{36}\.json$/.test(name)).map((name) => name.slice(0, -5)));
    } catch {
      return new Set();
    }
  },
};
