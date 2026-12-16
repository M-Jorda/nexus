import * as energyApi from '../api/energy.api';
import { todayDateKey } from '../lib/format';
import { queryClient } from '../lib/query-client';
import { addDaysKey } from '../lib/week';
import { canReachPc } from './can-reach-pc';
import { database } from './database';

// Mel, 2026-10-04 — the Sunday review is asked for at the first sync that
// reaches the PC on or after Sunday, once per week (the PC keeps it).
const DONE_KEY = 'weight.reviewWeekEnd';
let inFlight: Promise<void> | null = null;

function lastSunday(today: string): string {
  return addDaysKey(today, -new Date(`${today}T00:00:00Z`).getUTCDay());
}

export function ensureWeightReview(): Promise<void> {
  if (!canReachPc()) return Promise.resolve();
  inFlight ??= (async () => {
    const today = todayDateKey();
    const weekEnd = lastSunday(today);
    if ((await database.localStorage.get<string>(DONE_KEY)) === weekEnd) return;
    await energyApi.runWeightReview(today);
    await database.localStorage.set(DONE_KEY, weekEnd);
    await queryClient.invalidateQueries({ queryKey: ['weight-review'] });
  })()
    .catch((err) => console.warn('Weight review failed', err))
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}
