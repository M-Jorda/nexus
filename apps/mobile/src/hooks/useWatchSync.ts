import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { isHealthSyncEnabled, pushHealthActivity, recordHealthLocally } from '../offline/health-sync';
import { canReachPc } from '../offline/can-reach-pc';
import { activityBetween } from '../offline/energy-repo';
import { todayDateKey } from '../lib/format';
import { ensureHealthAccess } from '../lib/health-connect';
import { refreshNutritionWidget } from '../widgets/nutrition-widget/widget-task-handler';

// 'local': read into the phone, the PC out of reach (sent at the next sync).
export type WatchSyncResult = 'pushed' | 'local' | 'skipped' | 'failed';

// Mel, 2026-09-29: one tap reads the watch (Health Connect), sends it to the
// PC, then refreshes everything built on it — the energy estimate, calories,
// weight, activity. Every query is invalidated: only the screens on display
// refetch now, the others when opened.
// Mel, 2026-09-30: read into the phone first (the numbers shown come from
// there), with or without the PC; sent when it is in reach.
export function useWatchSync() {
  const queryClient = useQueryClient();
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState<WatchSyncResult | null>(null);

  async function sync(): Promise<WatchSyncResult> {
    setSyncing(true);
    try {
      let outcome: WatchSyncResult;
      if (!(await isHealthSyncEnabled())) {
        outcome = 'skipped';
      } else {
        // A permission added since (the watch's workouts) is asked once.
        await ensureHealthAccess();
        await recordHealthLocally({ force: true });
        outcome = canReachPc() ? await pushHealthActivity({ force: true }) : 'local';
        // Read on the phone even if the PC refused it: not a failure here.
        if (outcome === 'failed' || outcome === 'skipped') outcome = 'local';
      }
      await queryClient.invalidateQueries();
      void refreshNutritionWidget().catch(() => undefined);
      setResult(outcome);
      return outcome;
    } finally {
      setSyncing(false);
    }
  }

  return { sync, syncing, result };
}

// Mel, 2026-10-01 (38,000 steps shown for 13,000 walked, offline): what
// Health Connect just gave for today, to say in the message.
export async function todayStepsRead(): Promise<number | null> {
  const today = todayDateKey();
  const [row] = await activityBetween(today, today).catch(() => []);
  return row?.steps ?? null;
}
