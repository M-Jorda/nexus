import { readStoredFile } from '../services/file-service.js'
import { Worker } from 'bullmq'
import { PrismaClient } from '../lib/prisma-client.js'
import { findCatchUp } from '../services/catch-up-service.js'
import { digestConfig, fetchLatestDigest } from '../services/digest-service.js'
import { linkNoteToHealth, runTrendCheck, runWeeklyReview } from '../services/coach-service.js'
import { closeDay } from '../services/practice-service.js'
import { checkBattle } from '../services/battle-service.js'
import { runMonthlyRetreat } from '../services/void-service.js'
import {
  backfillCode,
  refreshLesson,
  backfillSummaries,
  prepareConceptLesson,
  prepareDayLessons,
  prepareLesson,
  prepareMonthlyQuiz,
  prepareWeeklyQuiz,
} from '../services/tech-learning-service.js'
import { runClassification, runFicheReview } from '../services/note-genre-service.js'
import {
  AI_RETRY_JOB_OPTIONS,
  RETRY_JOB_OPTIONS,
  connection,
  embeddingQueue,
  maintenanceQueue,
  sortQueue,
} from './queue-registry.js'

// Standalone client, same reasoning as the other workers.
const prisma = new PrismaClient()

const HOUR_MS = 60 * 60 * 1000
const STARTUP_DELAY_MS = 60 * 1000
const DIGEST_EVERY_MS = 30 * 60 * 1000
// Catch-up jobs clean up after themselves in Redis.
const CLEANUP = { removeOnComplete: true, removeOnFail: 100 }

export async function runCatchUp(now = new Date()): Promise<{ sort: number; embed: number }> {
  const { sortNoteIds, embedNoteIds, embedDreamIds } = await findCatchUp(prisma, now)
  // One job id per note and hour: a catch-up still queued isn't duplicated,
  // yet a job that failed can be tried again the next hour.
  const hour = Math.floor(now.getTime() / HOUR_MS)
  await sortQueue.addBulk(
    sortNoteIds.map((noteId) => ({
      name: 'sort-note',
      data: { noteId },
      opts: { ...AI_RETRY_JOB_OPTIONS, ...CLEANUP, jobId: `catchup-sort-${noteId}-${hour}` },
    })),
  )
  await embeddingQueue.addBulk([
    ...embedNoteIds.map((entityId) => ({
      name: 'generate-embeddings',
      data: { entityType: 'note' as const, entityId },
      opts: { ...RETRY_JOB_OPTIONS, ...CLEANUP, jobId: `catchup-embed-note-${entityId}-${hour}` },
    })),
    ...embedDreamIds.map((entityId) => ({
      name: 'generate-embeddings',
      data: { entityType: 'dream' as const, entityId },
      opts: { ...RETRY_JOB_OPTIONS, ...CLEANUP, jobId: `catchup-embed-dream-${entityId}-${hour}` },
    })),
  ])
  return { sort: sortNoteIds.length, embed: embedNoteIds.length + embedDreamIds.length }
}

let worker: Worker | null = null

export function startMaintenanceWorker(): Worker {
  if (worker) {
    return worker
  }
  worker = new Worker(
    'maintenance-queue',
    async (job) => {
      // Epic 21 — the day's automatic socle checks.
      if (job.name === 'practice-close') {
        job.log(`practice: ${await closeDay(prisma)} socle(s) checked`)
        return
      }
      // Epic 25 — the monthly retreat (La Voie, Vide).
      if (job.name === 'void-retreat') {
        job.log(`void: retreat ${await runMonthlyRetreat(prisma)}`)
        return
      }
      // Epic 23 — the battle's milestones and pace.
      if (job.name === 'battle-check') {
        job.log(`battle: ${(await checkBattle(prisma)) ? 'alert raised' : 'nothing'}`)
        return
      }
      // Mel, 2026-09-28 — the evening tech lesson and the Sunday quiz.
      if (job.name === 'learning-lesson') {
        const { userId, after, conceptId } = job.data as { userId?: unknown; after?: unknown; conceptId?: unknown }
        const forUser = typeof userId === 'string' ? userId : undefined
        // Mel, 2026-10-10: the lesson of a concept opened in the library.
        if (forUser && typeof conceptId === 'string') {
          job.log(`learning: ${conceptId} ${await prepareConceptLesson(prisma, forUser, conceptId)}`)
          return
        }
        // The replacement of a lesson tagged known; else the day's lessons.
        job.log(
          typeof after === 'string'
            ? `learning: lesson ${await prepareLesson(prisma, new Date(), forUser, after)}`
            : `learning: lessons ${await prepareDayLessons(prisma, new Date(), forUser)}`,
        )
        // The lessons written before the short definition (2026-09-30).
        job.log(`learning: ${await backfillSummaries(prisma)} summary(ies) added`)
        // The lessons written before the code card (2026-10-05).
        job.log(`learning: ${await backfillCode(prisma)} code card(s) added`)
        return
      }
      // Mel, 2026-10-05 — Esprit's genres and importance.
      if (job.name === 'notes-classify') {
        job.log(`notes: ${await runClassification(prisma)}`)
        return
      }
      // Mel, 2026-10-21 — the fiches judged again with today's date.
      if (job.name === 'fiches-review') {
        job.log(`fiches: ${await runFicheReview(prisma)}`)
        return
      }
      // Mel, 2026-10-10 — a lesson opened whose code really changed.
      if (job.name === 'learning-refresh') {
        const { lessonId } = job.data as { lessonId?: unknown }
        if (typeof lessonId === 'string') job.log(`learning: lesson ${lessonId} ${await refreshLesson(prisma, lessonId)}`)
        return
      }
      if (job.name === 'learning-quiz') {
        job.log(`learning: quiz ${await prepareWeeklyQuiz(prisma)}`)
        return
      }
      if (job.name === 'learning-quiz-monthly') {
        job.log(`learning: monthly quiz ${await prepareMonthlyQuiz(prisma)}`)
        return
      }
      // Epic 20 — the coach.
      if (job.name === 'coach-trends') {
        job.log(`coach: ${await runTrendCheck(prisma)} alert(s) raised`)
        return
      }
      if (job.name === 'coach-weekly') {
        job.log(`coach: weekly review ${await runWeeklyReview(prisma)}`)
        return
      }
      // Mel, 2026-10-12: a file kept on the PC, read by the AI into a note « Pour NEXUS ».
      if (job.name === 'read-file') {
        const fileId = String((job.data as { fileId?: unknown }).fileId ?? '')
        job.log(`file ${fileId}: ${await readStoredFile(prisma, fileId)}`)
        return
      }
      if (job.name === 'coach-note-link') {
        const noteId = String((job.data as { noteId?: unknown }).noteId ?? '')
        job.log(`coach: note link ${(await linkNoteToHealth(prisma, noteId)) ? 'raised' : 'none'}`)
        return
      }
      if (job.name === 'digest-fetch') {
        // Epic 19: the morning dev digest, read-only from the mailbox.
        const outcome = await fetchLatestDigest(prisma)
        job.log(`digest: ${outcome}`)
        return
      }
      const { sort, embed } = await runCatchUp()
      if (sort + embed > 0) {
        job.log(`catch-up: ${sort} sort(s), ${embed} embedding(s) queued again`)
        console.warn(`catch-up: ${sort} sort(s), ${embed} embedding(s) queued again`)
      }
    },
    { connection },
  )
  worker.on('failed', (job, err) => console.error(`maintenance job ${job?.id} failed:`, err))
  // Every hour (covers Gemini's daily reset at 09:00 Paris within the hour),
  // plus once shortly after startup.
  void maintenanceQueue
    .upsertJobScheduler('catch-up-hourly', { every: HOUR_MS }, { name: 'catch-up', opts: CLEANUP })
    .catch((err) => console.error('maintenance: could not schedule the catch-up', err))
  // Epic 21: close the day's socles at 23:50 (Paris).
  void maintenanceQueue
    .upsertJobScheduler(
      'practice-close-daily',
      { pattern: '50 23 * * *', tz: 'Europe/Paris' },
      { name: 'practice-close', opts: CLEANUP },
    )
    .catch((err) => console.error('maintenance: could not schedule the practice close', err))
  // Epic 25: the retreat on the 1st of each month, 09:00 (Paris).
  void maintenanceQueue
    .upsertJobScheduler(
      'void-retreat-monthly',
      { pattern: '0 9 1 * *', tz: 'Europe/Paris' },
      { name: 'void-retreat', opts: CLEANUP },
    )
    .catch((err) => console.error('maintenance: could not schedule the retreat', err))
  // Epic 23: the battle check, just after the trends (Paris).
  void maintenanceQueue
    .upsertJobScheduler(
      'battle-check-daily',
      { pattern: '5 12 * * *', tz: 'Europe/Paris' },
      { name: 'battle-check', opts: CLEANUP },
    )
    .catch((err) => console.error('maintenance: could not schedule the battle check', err))
  // Epic 20: trends every day at noon, the review on Sunday evening (Paris).
  void maintenanceQueue
    .upsertJobScheduler(
      'coach-trends-daily',
      { pattern: '0 12 * * *', tz: 'Europe/Paris' },
      { name: 'coach-trends', opts: CLEANUP },
    )
    .catch((err) => console.error('maintenance: could not schedule the coach trends', err))
  void maintenanceQueue
    .upsertJobScheduler(
      'coach-weekly-review',
      { pattern: '0 19 * * 0', tz: 'Europe/Paris' },
      { name: 'coach-weekly', opts: CLEANUP },
    )
    .catch((err) => console.error('maintenance: could not schedule the weekly review', err))
  // The lessons written before the short definition get one (2026-09-30).
  void backfillSummaries(prisma).catch((err) => console.error('maintenance: lesson summaries', err))
  // Mel, 2026-10-10 — « toutes les leçons sont désormais disponibles. Plus
  // aucune notification ou de devoir en faire 2/jour… finis les QCM »: no more
  // lessons written on a schedule nor quizzes; a lesson is written when Mel
  // opens its concept. The schedulers live in Redis: removed, not just gone.
  // Mel, 2026-10-10 — no lesson written again at night either: only when
  // opened and its code really changed.
  for (const id of ['learning-lesson-daily', 'learning-quiz-weekly', 'learning-quiz-monthly', 'learning-refresh-nightly']) {
    void maintenanceQueue
      .removeJobScheduler(id)
      .catch((err) => console.error(`maintenance: could not remove ${id}`, err))
  }
  // Mel, 2026-10-21: the fiches' importance with today's date (an event to
  // come shows, a past one doesn't), each morning and once after a start.
  void maintenanceQueue
    .upsertJobScheduler(
      'fiches-review-daily',
      { pattern: '10 5 * * *', tz: 'Europe/Paris' },
      { name: 'fiches-review', opts: { ...AI_RETRY_JOB_OPTIONS, ...CLEANUP } },
    )
    .catch((err) => console.error('maintenance: could not schedule the fiches review', err))
  void maintenanceQueue
    .add('fiches-review', {}, { ...AI_RETRY_JOB_OPTIONS, ...CLEANUP, delay: STARTUP_DELAY_MS })
    .catch((err) => console.error('maintenance: could not queue the fiches review', err))
  // Mel, 2026-10-05: the notes filed in Esprit, every half hour as a net (a
  // sorted note asks for it at once).
  void maintenanceQueue
    .upsertJobScheduler(
      'notes-classify-every-30-min',
      { pattern: '*/30 * * * *', tz: 'Europe/Paris' },
      { name: 'notes-classify', opts: { ...AI_RETRY_JOB_OPTIONS, ...CLEANUP } },
    )
    .catch((err) => console.error('maintenance: could not schedule the notes classification', err))
  if (digestConfig()) {
    void maintenanceQueue
      .upsertJobScheduler(
        'digest-every-30-min',
        { every: DIGEST_EVERY_MS },
        { name: 'digest-fetch', opts: CLEANUP },
      )
      .catch((err) => console.error('maintenance: could not schedule the digest fetch', err))
    void maintenanceQueue
      .add('digest-fetch', {}, { ...CLEANUP, delay: STARTUP_DELAY_MS })
      .catch((err) => console.error('maintenance: could not queue the startup digest fetch', err))
  }
  void maintenanceQueue
    .add('catch-up', {}, { ...CLEANUP, delay: STARTUP_DELAY_MS })
    .catch((err) => console.error('maintenance: could not queue the startup catch-up', err))
  return worker
}

export async function closeMaintenanceWorker(): Promise<void> {
  await worker?.close()
  worker = null
  await prisma.$disconnect()
}
