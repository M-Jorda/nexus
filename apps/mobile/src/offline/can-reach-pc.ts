import { useUiStore } from '../store/ui.store';
import { getIsConnected } from './network-monitor';

// Same check as reachability.ts::shouldAttemptNetwork, read straight from its
// sources instead of via the sync store: sync-executor.ts and
// training-hydration.ts are themselves imported by sync.store.ts, and going
// through it closed a require cycle (sync.store -> sync-executor ->
// reachability -> sync.store) that Metro warns can yield uninitialised values.
export function canReachPc(): boolean {
  return useUiStore.getState().pcBaseUrl !== null && getIsConnected();
}
