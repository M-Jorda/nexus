import { useSyncExternalStore } from 'react';
// SDK 54+: the classic functions live in /legacy.
import * as FileSystem from 'expo-file-system/legacy';
import * as Notifications from 'expo-notifications';
import type { Exercise, WorkoutSet } from '@nexus/types';
import { database } from '../offline/database';
import { newId } from '../offline/id';
import { CHANNEL_ID, KIND, ensureChannel } from '../notifications/reminders';
import { GeminiDirectError } from '../ai/gemini-direct';
import { analyzeSet, type Clip, type FormCheck, type PickedVideo } from './form-check';
import { L } from '../i18n';

// Mel, 2026-11-03 — « le traitement de la vidéo se fasse en background, avec
// un message… puis une notification ou une carte dans l'accueil qui dit que
// le traitement est fait… avec possibilité d'ouvrir la vidéo pour revoir le
// mouvement »: a filmed set goes into this queue and the sheet closes; Gemini
// watches it while Mel goes on. When it's done: a notification, a line on
// the Accueil's « Aujourd'hui » card, and /form-check/<id> — the verdict
// under the video, played at the passage watched.
// The video stays on the phone for that (our own copy, in the documents) and
// goes when Mel deletes it, or after KEEP_DAYS. NEXUS closed mid-way (killed
// by Android): the analysis is « interrompue », to start again from the
// kept video — again by itself at the next launch, within MAX_ATTEMPTS.
// Mel, 2026-11-03 — « si ça échoue, selon le problème, je veux que ça
// réessaie, sauf cas déconseillé »: a failure Gemini says may pass (network,
// server, the minute's quota, an empty answer) is tried again after a
// pause, up to MAX_ATTEMPTS; one that would fail the same way (no or a
// refused key, the day's quota, a video Gemini refuses) stops at once and
// says so.

export type FormCheckStatus = 'working' | 'done' | 'failed' | 'interrupted';

export interface FormCheckJob {
  id: string;
  exerciseId: string;
  exerciseName: string;
  createdAt: string;
  status: FormCheckStatus;
  video: PickedVideo;
  clip: Clip | null;
  // What Gemini is told: the exercise and the sets logged that day.
  exercise: Exercise;
  sets: WorkoutSet[];
  check: FormCheck | null;
  error: string | null;
  // Opened once done (the Accueil's line goes).
  seen: boolean;
  // « Garder pour le coach » done.
  kept: boolean;
  // Tries made (absent on older jobs), and while it waits for the next
  // one, why the last failed.
  attempts?: number;
  retryNote?: string | null;
  // In the queue, behind another analysis (still « working » for the screens).
  waiting?: boolean;
}

const KEY = 'form-checks';
const KEEP_DAYS = 14;
const MAX_ATTEMPTS = 3;
// An unknown error (not Gemini's): one more try costs little.
const UNKNOWN_RETRY_MS = 10_000;
// An analysis cut short by NEXUS closing restarts at launch if this recent.
const RESUME_WITHIN_MS = 24 * 3_600_000;
const DIR = `${FileSystem.documentDirectory ?? ''}form-checks/`;

let jobs: FormCheckJob[] = [];
let loaded = false;
// Analyses running in this launch (any other « working » one was cut short).
const running = new Set<string>();
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function persist(): void {
  void database.localStorage.set(KEY, JSON.stringify(jobs)).catch(() => undefined);
}

function update(id: string, change: Partial<FormCheckJob>): void {
  jobs = jobs.map((job) => (job.id === id ? { ...job, ...change } : job));
  persist();
  emit();
}

// Read once per launch; the old ones (and their videos) go.
export async function loadFormChecks(): Promise<void> {
  if (loaded) return;
  loaded = true;
  let stored: FormCheckJob[] = [];
  try {
    const raw = await database.localStorage.get<string>(KEY);
    stored = raw ? (JSON.parse(raw as string) as FormCheckJob[]) : [];
  } catch {
    stored = [];
  }
  const limit = Date.now() - KEEP_DAYS * 86_400_000;
  const old = stored.filter((job) => Date.parse(job.createdAt) < limit);
  for (const job of old) forgetOwnVideo(job.video);
  jobs = [
    ...jobs,
    ...stored
      .filter((job) => Date.parse(job.createdAt) >= limit && !jobs.some((current) => current.id === job.id))
      .map((job) =>
        job.status === 'working' && !running.has(job.id) ? { ...job, status: 'interrupted' as const } : job,
      ),
  ];
  persist();
  emit();
  for (const job of jobs) {
    const fresh = Date.now() - Date.parse(job.createdAt) < RESUME_WITHIN_MS;
    if (job.status === 'interrupted' && fresh && (job.attempts ?? 1) < MAX_ATTEMPTS && !running.has(job.id)) {
      update(job.id, { status: 'working', error: null, retryNote: L().sport.formCheck.resumed });
      enqueue({ ...job, status: 'working' });
    }
  }
}

function forgetOwnVideo(video: PickedVideo): void {
  if (video.uri.startsWith(DIR)) void FileSystem.deleteAsync(video.uri, { idempotent: true }).catch(() => undefined);
}

// The picker's file lives in the cache, which Android may empty: ours goes to
// the documents, to be watched again with the verdict.
async function keepVideo(video: PickedVideo, id: string): Promise<PickedVideo> {
  if (!FileSystem.cacheDirectory || !video.uri.startsWith(FileSystem.cacheDirectory) || !DIR) return video;
  try {
    await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => undefined);
    const to = `${DIR}${id}.${video.mimeType.includes('quicktime') ? 'mov' : 'mp4'}`;
    if (video.fromCamera) await FileSystem.moveAsync({ from: video.uri, to });
    else await FileSystem.copyAsync({ from: video.uri, to });
    return { ...video, uri: to };
  } catch {
    return video;
  }
}

export async function startFormCheck(input: {
  video: PickedVideo;
  clip: Clip | null;
  exercise: Exercise;
  sets: WorkoutSet[];
}): Promise<string> {
  await loadFormChecks();
  const id = newId();
  const video = await keepVideo(input.video, id);
  const job: FormCheckJob = {
    id,
    exerciseId: input.exercise.id,
    exerciseName: input.exercise.name,
    createdAt: new Date().toISOString(),
    status: 'working',
    video,
    clip: input.clip,
    exercise: input.exercise,
    sets: input.sets,
    check: null,
    error: null,
    seen: false,
    kept: false,
  };
  jobs = [job, ...jobs];
  persist();
  emit();
  enqueue(job);
  return id;
}

export function retryFormCheck(id: string): void {
  const job = jobs.find((item) => item.id === id);
  if (!job || running.has(id)) return;
  update(id, { status: 'working', error: null, check: null, attempts: 0, retryNote: null });
  enqueue({ ...job, status: 'working' });
}

const exists = (id: string) => jobs.some((job) => job.id === id);

// Mel, 2026-11-03 — « plusieurs vidéos… pas de file d'attente, elles se
// marchent dessus »: several uploads at once ran out Gemini's minute quota
// together. One analysis at a time, in the order they came; the others wait.
let queue: Promise<void> = Promise.resolve();

function enqueue(job: FormCheckJob): void {
  running.add(job.id);
  update(job.id, { waiting: true });
  queue = queue.then(() => run(job)).catch(() => undefined);
}

// Analyses waiting before this one (0: it is the one running).
export function placeInQueue(id: string): number {
  const waiting = jobs.filter((job) => job.status === 'working' && job.waiting && running.has(job.id));
  const index = [...waiting].reverse().findIndex((job) => job.id === id);
  return index < 0 ? 0 : index + 1;
}

async function run(job: FormCheckJob): Promise<void> {
  try {
    if (!exists(job.id)) return;
    update(job.id, { waiting: false });
    for (;;) {
      const attempts = (jobs.find((item) => item.id === job.id)?.attempts ?? 0) + 1;
      update(job.id, { attempts });
      try {
        const check = await analyzeSet(job.video, job.clip, job.exercise, job.sets);
        if (!exists(job.id)) return;
        update(job.id, { status: 'done', check, retryNote: null });
        await notify(
          job.id,
          L().sport.formCheck.ready(job.exerciseName),
          check.readable
            ? check.problems[0]?.issue
              ? L().sport.formCheck.toFix(check.problems[0].issue)
              : L().sport.formCheck.nothingWrong
            : L().sport.formCheck.notJudged,
        );
        return;
      } catch (error) {
        if (!exists(job.id)) return;
        const message = error instanceof Error ? error.message : L().sport.formCheck.failed;
        const wait = error instanceof GeminiDirectError ? error.retryInMs : UNKNOWN_RETRY_MS;
        if (wait !== null && attempts < MAX_ATTEMPTS) {
          update(job.id, {
            retryNote: L().sport.formCheck.retryIn(message, attempts + 1, MAX_ATTEMPTS, Math.round(wait / 1000)),
          });
          await new Promise((resolve) => setTimeout(resolve, wait));
          if (!exists(job.id)) return;
          update(job.id, { retryNote: L().sport.formCheck.attempt(attempts + 1, MAX_ATTEMPTS, message) });
          continue;
        }
        const final =
          wait === null
            ? L().sport.formCheck.noUse(message)
            : L().sport.formCheck.later(message, attempts);
        update(job.id, { status: 'failed', error: final, retryNote: null });
        await notify(job.id, L().sport.formCheck.impossible(job.exerciseName), final);
        return;
      }
    }
  } finally {
    running.delete(job.id);
  }
}

async function notify(id: string, title: string, body: string): Promise<void> {
  try {
    if (!(await Notifications.getPermissionsAsync()).granted) return;
    await ensureChannel();
    await Notifications.scheduleNotificationAsync({
      content: { title, body, data: { kind: KIND, url: `/form-check/${id}` } },
      trigger: { channelId: CHANNEL_ID },
    });
  } catch {
    // The Accueil's line still says it.
  }
}

export function markFormCheckSeen(id: string): void {
  const job = jobs.find((item) => item.id === id);
  if (job && job.status !== 'working' && !job.seen) update(id, { seen: true });
}

export function markFormCheckKept(id: string): void {
  update(id, { kept: true });
}

export function deleteFormCheck(id: string): void {
  const job = jobs.find((item) => item.id === id);
  if (!job) return;
  forgetOwnVideo(job.video);
  jobs = jobs.filter((item) => item.id !== id);
  persist();
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  void loadFormChecks();
  return () => listeners.delete(listener);
}

export function useFormChecks(): FormCheckJob[] {
  return useSyncExternalStore(subscribe, () => jobs);
}
