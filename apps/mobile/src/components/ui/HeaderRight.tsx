import type { ReactNode } from 'react';
import { View } from 'react-native';
import { SyncDot } from './SyncDot';

// DL-V2-24: every header carries the sync dot. A screen that sets its own
// `headerRight` replaces the root Stack's one — wrap it with this so the
// dot stays, right of the screen's action. No action → the dot alone.
export function withSyncDot(render?: () => ReactNode): () => ReactNode {
  return () => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      {render ? render() : null}
      <SyncDot />
    </View>
  );
}
