import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  healthDiagnostic,
  healthStatus,
  openHealthSettings,
  requestHealthAccess,
  type HealthStatus,
} from '../../lib/health-connect';
import {
  isHealthSyncEnabled,
  lastHealthPush,
  pushHealthActivity,
  setHealthSyncEnabled,
} from '../../offline/health-sync';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';
import { formatDate } from '../../i18n/format';

// Story 13.2 — connect Android Health Connect (steps, calories, heart rate,
// sleep, scale) and push it to NEXUS.
export function HealthConnectSection() {
  const theme = useTheme();
  const router = useRouter();
  const [status, setStatus] = useState<HealthStatus | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [last, setLast] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [diagnostic, setDiagnostic] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const next = await healthStatus();
    setStatus(next);
    setDiagnostic(next === 'available' ? null : await healthDiagnostic());
    setEnabled(await isHealthSyncEnabled());
    setLast(await lastHealthPush());
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function connect(): Promise<void> {
    setBusy(true);
    try {
      if (!(await requestHealthAccess())) {
        setMessage(L().socle.healthConnect.noPermission);
        return;
      }
      await setHealthSyncEnabled(true);
      const result = await pushHealthActivity({ force: true });
      setMessage(
        result === 'pushed'
          ? L().socle.healthConnect.sent
          : result === 'failed'
            ? L().socle.healthConnect.sendFailed
            : L().socle.healthConnect.noData,
      );
    } catch {
      setMessage(L().socle.healthConnect.connectFailed);
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  async function syncNow(): Promise<void> {
    setBusy(true);
    const result = await pushHealthActivity({ force: true });
    setMessage(
      result === 'pushed'
        ? L().socle.healthConnect.sent
        : result === 'failed'
          ? L().socle.healthConnect.sendFailed
          : L().socle.healthConnect.nothingToSend,
    );
    setBusy(false);
    await refresh();
  }

  async function disconnect(): Promise<void> {
    await setHealthSyncEnabled(false);
    setMessage(null);
    await refresh();
  }

  const button = (label: string, onPress: () => void, primary = false) => (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      style={[
        styles.button,
        { borderRadius: theme.rounded.md },
        primary
          ? { backgroundColor: theme.colors.accent }
          : { borderWidth: 1, borderColor: theme.colors.borderHairline },
        busy && styles.disabled,
      ]}
      onPress={onPress}
    >
      <Text style={[styles.buttonText, { color: primary ? theme.colors.accentForeground : theme.colors.inkPrimary }]}>
        {label}
      </Text>
    </Pressable>
  );

  return (
    <View style={styles.section}>
      <Text style={[styles.label, { color: theme.colors.inkPrimary }]}>Health Connect</Text>
      <Text style={[styles.text, { color: theme.colors.inkSecondary }]}>
        {status === null ? '…' : L().socle.healthConnect.status[status]}
        {enabled && status === 'available'
          ? L().socle.healthConnect.connected(
              last ? formatDate(last, { dateStyle: 'short', timeStyle: 'short' }) : null,
            )
          : ''}
      </Text>
      {diagnostic ? <Text style={[styles.hint, { color: theme.colors.inkDisabled }]}>{diagnostic}</Text> : null}
      <Text style={[styles.hint, { color: theme.colors.inkDisabled }]}>{L().socle.healthConnect.what}</Text>
      {status === 'available' ? (
        <View style={styles.buttons}>
          {enabled
            ? button(L().socle.healthConnect.syncNow, () => void syncNow(), true)
            : button(L().socle.healthConnect.connect, () => void connect(), true)}
          {button(L().socle.healthConnect.see, () => router.push('/health/activity'))}
          {button(L().socle.healthConnect.permissions, openHealthSettings)}
          {enabled ? button(L().socle.healthConnect.disconnect, () => void disconnect()) : null}
        </View>
      ) : null}
      {message ? (
        <Text accessibilityLiveRegion="polite" style={[styles.text, { color: theme.colors.inkSecondary }]}>
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  label: {
    fontSize: 13,
    fontWeight: '500',
  },
  text: {
    fontSize: 14,
  },
  hint: {
    fontSize: 12,
  },
  buttons: {
    gap: 8,
    marginTop: 4,
  },
  button: {
    minHeight: 48,
    padding: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontWeight: '500',
  },
  disabled: {
    opacity: 0.6,
  },
});
