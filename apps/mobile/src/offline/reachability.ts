import { useUiStore } from '../store/ui.store';
import { useSyncStore } from '../store/sync.store';

// A network attempt should only be made when a PC is configured AND the
// device is actually online (NetInfo-backed, Story 10.1's network-monitor).
// Gating on `pcBaseUrl` alone (this app's pre-Epic-10 model) leaves a
// genuinely offline read stuck in a query's `isLoading` state for the full
// request timeout before falling back to local data — a visible spinner
// exactly where Story 10.5 AC4 (and Story 9.6's identical wording for the
// Idea Graph) requires none.
export function shouldAttemptNetwork(): boolean {
  return useUiStore.getState().pcBaseUrl !== null && useSyncStore.getState().isOnline;
}
