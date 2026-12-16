import { pushHealthActivity, recordHealthLocally } from './health-sync';
import { syncWeightPhotos } from './photo-repo';
import { syncExercisePhotos } from './exercise-photo-repo';
import { syncXp } from './xp-repo';
import { ensureWeightReview } from './weight-review';
import type { SyncOperation } from '@nexus/types';
import { onDeviceOnline, onReconnect } from './network-monitor';
import { sortPendingHere } from '../ai/sort-here';
import { flushFileCopies } from '../lib/file-copies';
import { classifyPendingHere } from '../ai/classify-here';
import { database } from './database';
import * as syncApi from '../api/sync.api';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';
import { apiClient } from '../api/client';
import {
  applyTrainingSuccess,
  dropDeletedOnServer,
  isFinalTrainingFailure,
  pendingTrainingRecords,
  planTrainingOperations,
  type PlannedTrainingOperation,
} from './training-sync-plan';
import { canReachPc } from './can-reach-pc';
import { hydrateTraining } from './training-hydration';
import {
  applyLocalSuccess,
  hydrateLocal,
  pendingLocalRecords,
  planLocalOperations,
  type PlannedLocalOperation,
} from './local-sync';

// Matches apps/api/src/schemas/sync-schema.ts's `syncRequestSchema.operations.max(50)`
// — a device that accumulated more than 50 pending records must not send
// them all in one request (Zod would reject the whole batch and sync would
// fail permanently for all of them, not just the excess).
const MAX_OPERATIONS_PER_REQUEST = 50;

// Story 29.1: the last run that reached the PC with nothing refused — the PC's
// copy (the backup) is up to date as of then.
const LAST_BACKUP_KEY = 'sync.lastBackup';

export async function lastBackupAt(): Promise<number | null> {
  const value = await database.localStorage.get<number>(LAST_BACKUP_KEY).catch(() => null);
  return typeof value === 'number' ? value : null;
}

// Diagnostic (Mel, 2026-09-30: the pull never ran): the last error, the
// stage it came from, kept on the phone (Réglages → Sauvegarde) and sent in a
// /health request's query, which the PC's log keeps (a release build writes
// no console output).
const LAST_ERROR_KEY = 'sync.lastError';
let stage = 'start';

export async function lastSyncError(): Promise<string | null> {
  const value = await database.localStorage.get<string>(LAST_ERROR_KEY).catch(() => null);
  return typeof value === 'string' && value.length > 0 ? value : null;
}

async function reportError(err: unknown): Promise<void> {
  const message =
    `${stage}: ${err instanceof Error ? `${err.name} ${err.message} ${(err.stack ?? '').split('\n').slice(0, 3).join(' | ')}` : String(err)}`.slice(
      0,
      600,
    );
  await database.localStorage.set(LAST_ERROR_KEY, message).catch(() => undefined);
  void apiClient
    .get('/health', { baseURL: useUiStore.getState().pcBaseUrl ?? undefined, params: { syncError: message } })
    .catch(() => undefined);
}

async function recordBackup(): Promise<void> {
  await database.localStorage.set(LAST_ERROR_KEY, '').catch(() => undefined);
  await database.localStorage.set(LAST_BACKUP_KEY, Date.now()).catch(() => undefined);
}

export type SyncState = 'idle' | 'syncing' | 'synced' | 'error';
type SyncStateListener = (state: SyncState) => void;

const stateListeners = new Set<SyncStateListener>();
let isSyncing = false;
// Story 10.3 AC1 says a reconnect event triggers sync — but if one arrives
// while a sync from a *previous* reconnect is still in flight, the early
// `return` below would otherwise drop it silently, leaving records pending
// until some later, unrelated reconnect happens to fire again.
let rerunRequested = false;

export function onSyncStateChange(listener: SyncStateListener): () => void {
  stateListeners.add(listener);
  return () => stateListeners.delete(listener);
}

function setState(state: SyncState): void {
  stateListeners.forEach((listener) => listener(state));
}

// A voice note's audio (base64, often megabytes) goes up alone, with a long
// timeout: inside a batch on the 15 s default it never made it over
// Tailscale, failed every run and kept the note "En attente du PC" (Mel,
// 2026-10-06). Order is kept, so parents still precede their children.
const AUDIO_SYNC_TIMEOUT_MS = 300_000;

function carriesAudio(operation: SyncOperation): boolean {
  return typeof (operation.payload as { audioBase64?: unknown } | null)?.audioBase64 === 'string';
}

function batches(operations: SyncOperation[]): SyncOperation[][] {
  const result: SyncOperation[][] = [];
  let current: SyncOperation[] = [];
  for (const operation of operations) {
    if (carriesAudio(operation)) {
      if (current.length > 0) result.push(current);
      result.push([operation]);
      current = [];
      continue;
    }
    current.push(operation);
    if (current.length === MAX_OPERATIONS_PER_REQUEST) {
      result.push(current);
      current = [];
    }
  }
  if (current.length > 0) result.push(current);
  return result;
}

// Story 10.3 AC1/AC2, one engine since Story 26.6: every table the phone owns
// (local-sync.ts) and the training rows (training-sync-plan.ts) go under a
// key that changes with each local change, so a sync interrupted mid-request
// (AC4) resends identical keys and the server's idempotency ledger (Story
// 10.2 AC2) de-dupes it, while a later edit is never answered from it.
// A run stuck this long (a promise that never settles) doesn't block the next
// — longer than an audio upload may take, or a second run would resend it.
const STUCK_MS = 360_000;
let syncStartedAt = 0;

// A scan that wrote gains after the pull: they still have to be sent.
function rescanned(written: number): void {
  if (written > 0) void runSync();
}

export async function runSync(): Promise<void> {
  if (isSyncing && Date.now() - syncStartedAt > STUCK_MS) {
    void reportError(new Error(`stuck since ${new Date(syncStartedAt).toISOString()}`));
    isSyncing = false;
  }
  if (isSyncing || !useAuthStore.getState().signedIn) {
    rerunRequested = true;
    return;
  }
  // Story 31.1: the journey's gains are read from what the phone holds, with
  // or without the PC. Started here, not waited for: this run's push does not
  // wait for it (what it writes goes out with the next run, which `rescanned`
  // asks for). It also reads the lesson queue before a pull empties it.
  void syncXp().then(rescanned);
  // Story 27.1: the watch's days are kept on the phone with or without the
  // PC (throttled, in the background, never throws).
  void recordHealthLocally();
  // Story 12.3: training writes call runSync() on every change, including at
  // the gym with no PC in reach — offline is the normal state there, not an
  // error. The next reconnect (onReconnect below) picks everything up.
  if (!canReachPc()) {
    // Mel, 2026-10-12 — the PC away: Gemini sorts here what it hasn't had
    // (sort-here.ts; nothing when there's no network or no key).
    // …then files them in Esprit (classify-here.ts).
    void sortPendingHere().then(() => classifyPendingHere());
    return;
  }
  isSyncing = true;
  syncStartedAt = Date.now();
  rerunRequested = false;
  setState('syncing');

  let allSucceeded = true;

  try {
    // After a launch or a return: the PC's data first, so a push that fails
    // never keeps it from the phone (the pull never overwrites pending rows).
    if (forceNextPull) {
      stage = 'pull-first';
      await pullTraining();
      await pullLocal();
      stage = 'pulled';
    }
    stage = 'plan';
    const operations: SyncOperation[] = [];

    // The phone's tables: the parents pass (notes, events, people, habits…)
    // before the children pass (what points at them: mentions, facts, checks,
    // examens…). Keys: fresh UUIDs, or a pre-engine row's id (the key the
    // legacy loop sent it under).
    const localByKey = new Map<string, PlannedLocalOperation>();
    const localParents = await planLocalOperations('parents', await pendingLocalRecords('parents'));
    const localChildren = await planLocalOperations('children', await pendingLocalRecords('children'));
    for (const planned of localParents) {
      operations.push(planned.operation);
      localByKey.set(planned.key, planned);
    }

    for (const planned of localChildren) {
      operations.push(planned.operation);
      localByKey.set(planned.key, planned);
    }

    // Epic 12 training rows: versioned keys + tombstones, appended last in
    // parent-first/child-first order (training-sync-plan.ts).
    const trainingByKey = new Map<string, PlannedTrainingOperation>();
    for (const planned of planTrainingOperations(await pendingTrainingRecords())) {
      operations.push(planned.operation);
      trainingByKey.set(planned.operation.idempotencyKey, planned);
    }

    stage = `planned ${operations.length}`;
    if (operations.length === 0) {
      // Nothing to push, but the server may have changed data.
      await pullTraining();
      await pullLocal();
      // Story 13.2: watch activity — in the background, never holding the
      // sync (throttled, one at a time, never throws).
      void pushHealthActivity();
      void syncWeightPhotos();
      void syncExercisePhotos();
      void syncXp().then(rescanned);
      // Mel, 2026-10-12: the files' copies (their notes on the PC first).
      void flushFileCopies();
      void ensureWeightReview();
      await recordBackup();
      setState('idle');
      return;
    }

    stage = 'push';
    for (const batch of batches(operations)) {
      const { results } = await syncApi.sync(batch, batch.some(carriesAudio) ? AUDIO_SYNC_TIMEOUT_MS : undefined);

      const localSucceeded: PlannedLocalOperation[] = [];
      const trainingSucceeded: PlannedTrainingOperation[] = [];
      const trainingDropped: PlannedTrainingOperation[] = [];
      for (const result of results) {
        const planned = trainingByKey.get(result.idempotencyKey);
        if (result.success) {
          const local = localByKey.get(result.idempotencyKey);
          if (local) {
            localSucceeded.push(local);
          }
          if (planned) {
            trainingSucceeded.push(planned);
          }
        } else if (planned && isFinalTrainingFailure(result)) {
          // Deleted server-side: resolved by dropping it, not an error.
          trainingDropped.push(planned);
        } else {
          allSucceeded = false;
        }
      }

      if (localSucceeded.length > 0 || trainingSucceeded.length > 0 || trainingDropped.length > 0) {
        await database.write(async () => {
          for (const planned of localSucceeded) {
            await applyLocalSuccess(planned).catch((err: unknown) => {
              console.warn('Local sync: could not mark synced', err);
            });
          }
          // One odd training row (e.g. destroyed mid-flight in a way the
          // guards didn't foresee) must not abort marking all the others.
          for (const planned of trainingSucceeded) {
            await applyTrainingSuccess(planned).catch((err: unknown) => {
              console.warn('Training sync: could not mark synced', err);
            });
          }
          for (const planned of trainingDropped) {
            await dropDeletedOnServer(planned).catch((err: unknown) => {
              console.warn('Training sync: could not drop server-deleted row', err);
            });
          }
        });
      }
    }

    // Push first, then pull (Story 12.3 AC6).
    await pullTraining();
    await pullLocal();
    void pushHealthActivity();
    void syncWeightPhotos();
    void syncExercisePhotos();
    void syncXp().then(rescanned);
    // Mel, 2026-10-12: the files' copies (their notes on the PC first).
    void flushFileCopies();
    void ensureWeightReview();

    // A batch where every operation came back `success: false` (e.g. a
    // habit deleted server-side, stale validation) must not tell the user
    // everything is fine — those records stay `pending_sync` and get
    // retried on the next reconnect.
    stage = `done ${allSucceeded}`;
    if (allSucceeded) await recordBackup();
    setState(allSucceeded ? 'synced' : 'error');
  } catch (err) {
    void reportError(err);
    setState('error');
  } finally {
    isSyncing = false;
    if (rerunRequested) {
      rerunRequested = false;
      void runSync();
    }
  }
}

// Mel, 2026-10-06 — every checked set runs a sync: re-reading every session
// each time kept the database's single writer busy, and the next check (and
// its rest) waited seconds. Same spacing as the local tables' pull; the
// first run after a (re)connection still pulls.
let lastTrainingPullAt = 0;

// A failed pull only means the local training mirror is a little stale; it
// must not turn a successful push into an 'error' state.
async function pullTraining(): Promise<void> {
  if (!forceNextPull && Date.now() - lastTrainingPullAt < PULL_SPACING_MS) return;
  try {
    await hydrateTraining();
    lastTrainingPullAt = Date.now();
  } catch (err) {
    stage = 'pull-training';
    void reportError(err);
  }
}

// Same rule for the local-first tables (Epic 26). A burst of writes (each
// runs a sync) reads the snapshot back at most every PULL_SPACING_MS; the
// first run after a (re)connection or a sign-in always does — that's what
// restores everything on a new phone.
const PULL_SPACING_MS = 15_000;
let lastPullAt = 0;
let forceNextPull = true;

async function pullLocal(): Promise<void> {
  if (!forceNextPull && Date.now() - lastPullAt < PULL_SPACING_MS) return;
  try {
    await hydrateLocal();
    lastPullAt = Date.now();
    forceNextPull = false;
  } catch (err) {
    stage = 'pull';
    void reportError(err);
  }
}

let unsubscribeReconnect: (() => void) | null = null;
let unsubscribeDeviceOnline: (() => void) | null = null;

export function startSyncExecutor(): void {
  if (unsubscribeReconnect) {
    return;
  }
  forceNextPull = true;
  unsubscribeReconnect = onReconnect(() => {
    forceNextPull = true;
    void runSync();
  });
  // The phone's network back, the PC still away: what waited for a network.
  unsubscribeDeviceOnline = onDeviceOnline(() => void sortPendingHere().then(() => classifyPendingHere()));
  // Usually a no-op — the PC isn't known reachable until the first probe
  // answers, and that answer fires onReconnect above. Kept for a restart of
  // the executor (sign-in) while the monitor already knows the PC is there.
  void runSync();
}

export function stopSyncExecutor(): void {
  unsubscribeReconnect?.();
  unsubscribeReconnect = null;
  unsubscribeDeviceOnline?.();
  unsubscribeDeviceOnline = null;
}
