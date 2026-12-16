import { create } from 'zustand';
import { pendingTrainingRecords } from '../offline/training-sync-plan';
import { pendingLocalCount } from '../offline/local-sync';
import { getIsConnected, onConnectivityChange } from '../offline/network-monitor';
import { onSyncStateChange, type SyncState } from '../offline/sync-executor';

interface SyncStoreState {
  isOnline: boolean;
  syncState: SyncState;
  pendingCount: number;
  refreshPendingCount: () => Promise<void>;
}

export const useSyncStore = create<SyncStoreState>((set, get) => {
  onConnectivityChange((isConnected) => set({ isOnline: isConnected }));
  onSyncStateChange((state) => {
    set({ syncState: state });
    // Successful/idle transitions are exactly when the pending count can
    // have changed (records just got marked synced, or a sync attempt found
    // nothing to do) — refresh it so the tab badge (AC4) stays accurate.
    if (state === 'synced' || state === 'idle') {
      void get().refreshPendingCount();
    }
  });

  return {
    isOnline: getIsConnected(),
    syncState: 'idle',
    pendingCount: 0,
    refreshPendingCount: async () => {
      let total = 0;
      // Epic 12 training rows sync under their own contract but are just as
      // "pending" for the badge.
      (await pendingTrainingRecords()).forEach((records) => {
        total += records.length;
      });
      // And the Epic 26 local-first tables.
      total += await pendingLocalCount();
      set({ pendingCount: total });
    },
  };
});
