import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { lastBackupAt, lastSyncError, onSyncStateChange, runSync } from '../../offline/sync-executor';
import { useSyncStore } from '../../store/sync.store';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Story 29.1 — Réglages → Sauvegarde: everything lives on the phone, the PC
// keeps a copy. When it was last brought up to date, what still waits.
function since(timestamp: number | null): string {
  if (timestamp === null) return L().socle.backupMore.never;
  const minutes = Math.round((Date.now() - timestamp) / 60_000);
  if (minutes < 2) return L().socle.backup.justNow;
  if (minutes < 60) return L().socle.backup.minutes(minutes);
  const hours = Math.round(minutes / 60);
  if (hours < 24) return L().socle.backup.hours(hours);
  const days = Math.round(hours / 24);
  return L().socle.backup.days(days);
}

export function BackupSection() {
  const theme = useTheme();
  const pending = useSyncStore((state) => state.pendingCount);
  const syncState = useSyncStore((state) => state.syncState);
  const [last, setLast] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const read = () => {
      void lastBackupAt().then(setLast);
      void lastSyncError().then(setError);
    };
    read();
    return onSyncStateChange((state) => {
      if (state !== 'syncing') read();
    });
  }, []);

  const busy = syncState === 'syncing';
  return (
    <View style={styles.section}>
      <Text style={[styles.text, { color: theme.colors.inkSecondary }]}>{L().socle.backup.intro}</Text>
      <Text style={[styles.label, { color: theme.colors.inkPrimary }]}>{L().socle.backupMore.last(since(last))}</Text>
      <Text style={[styles.label, { color: theme.colors.inkPrimary }]}>
        {pending === 0 ? L().socle.backup.nothing : L().socle.backup.pending(pending)}
      </Text>
      {error ? (
        <Text selectable style={[styles.error, { color: theme.colors.danger }]}>
          {L().socle.backup.lastError(error)}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        style={[
          styles.button,
          { borderRadius: theme.rounded.md, backgroundColor: theme.colors.accent },
          busy && styles.disabled,
        ]}
        onPress={() => void runSync()}
      >
        <Text style={[styles.buttonText, { color: theme.colors.accentForeground }]}>
          {busy ? L().socle.backup.running : L().socle.backup.now}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  label: { fontSize: 13, fontWeight: '500' },
  text: { fontSize: 14 },
  error: { fontSize: 12 },
  button: { minHeight: 48, padding: 12, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  buttonText: { fontWeight: '500' },
  disabled: { opacity: 0.6 },
});
