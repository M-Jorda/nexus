import { Q } from '@nozbe/watermelondb';
import { database } from './database';
import { newId } from './id';
import { runSync } from './sync-executor';
import { syncXp } from './xp-repo';
import type { LessonReadModel } from './models/LessonReadModel';
import type { Familiarity } from '@nexus/types';
import { lessonStore } from '../lib/lesson-store';

// Story 26.5: a lesson marked read works away from the PC — at once in the
// copies kept on the phone (lib/lesson-store.ts), and queued for the PC,
// which moves its concept on (local-sync.ts, 'lesson_read').

// Mel, 2026-09-30 — the evening tag (and the QCM score) goes with the read.
export interface LessonTag {
  familiarity: Familiarity;
  score: { right: number; total: number } | null;
}

export async function markLessonRead(lessonId: string, tag?: LessonTag): Promise<void> {
  const now = new Date().toISOString();
  await database.write(async () => {
    await database.get<LessonReadModel>('lesson_reads').create((read) => {
      read._raw.id = newId();
      read.lessonId = lessonId;
      read.familiarity = tag?.familiarity ?? null;
      read.eveningRight = tag?.score?.right ?? null;
      read.eveningTotal = tag?.score?.total ?? null;
      read.deleted = false;
      read.syncKey = newId();
      read.pendingSync = true;
      read.updatedAt = new Date();
    });
  });
  const tagged = tag ? { familiarity: tag.familiarity } : {};
  const lesson = await lessonStore.readLesson(lessonId).catch(() => null);
  if (lesson) {
    await lessonStore
      .saveLesson({
        ...lesson,
        readAt: lesson.readAt ?? now,
        ...tagged,
        ...(tag?.score ? { eveningScore: tag.score } : {}),
      })
      .catch(() => undefined);
  }
  const lessons = await lessonStore.readLessons().catch(() => null);
  if (lessons) {
    await lessonStore
      .saveLessons(
        lessons.map((item) => (item.id === lessonId ? { ...item, readAt: item.readAt ?? now, ...tagged } : item)),
      )
      .catch(() => undefined);
  }
  const today = await lessonStore.readToday().catch(() => null);
  if (today?.lesson?.id === lessonId) {
    await lessonStore
      .saveToday({
        ...today,
        lesson: {
          ...today.lesson,
          readAt: today.lesson.readAt ?? now,
          ...tagged,
          ...(tag?.score ? { eveningScore: tag.score } : {}),
        },
      })
      .catch(() => undefined);
  }
  // Story 31.1: the read is a queue the pull empties: the gain is read now.
  void syncXp();
  void runSync();
}

// Read (and tagged) here, not sent yet: the PC's copy doesn't know it. The
// latest read of each lesson.
export async function pendingReads(): Promise<Map<string, LessonTag | null>> {
  const rows = await database
    .get<LessonReadModel>('lesson_reads')
    .query(Q.where('pending_sync', true), Q.sortBy('created_at', Q.asc))
    .fetch();
  const reads = new Map<string, LessonTag | null>();
  for (const row of rows) {
    reads.set(
      row.lessonId,
      row.familiarity
        ? {
            familiarity: row.familiarity,
            score:
              row.eveningRight !== null && row.eveningTotal !== null
                ? { right: row.eveningRight, total: row.eveningTotal }
                : null,
          }
        : (reads.get(row.lessonId) ?? null),
    );
  }
  return reads;
}
