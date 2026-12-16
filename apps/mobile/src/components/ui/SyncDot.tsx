import { View } from 'react-native';
import { useSyncStore } from '../../store/sync.store';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// DL-V2-24 / FR-27: a small ambient dot in every header — grey offline,
// orange while changes are waiting or syncing, green once everything is on
// the PC. Not a tap target; the state is spoken through the label.
export function SyncDot() {
  const theme = useTheme();
  const isOnline = useSyncStore((state) => state.isOnline);
  const syncState = useSyncStore((state) => state.syncState);
  const pendingCount = useSyncStore((state) => state.pendingCount);

  let color: string = theme.colors.success;
  let label = L().socle.sync.done;
  if (!isOnline) {
    color = theme.colors.inkSecondary;
    label = L().socle.sync.offline;
  } else if (syncState === 'syncing' || syncState === 'error' || pendingCount > 0) {
    // 'error' while online: the queued changes are still waiting to go out.
    color = theme.colors.accent;
    label = L().socle.sync.running;
  }

  return (
    <View
      accessible
      accessibilityLabel={label}
      style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }}
    />
  );
}
