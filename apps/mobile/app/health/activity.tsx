import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import type { DailyActivityInput, PutDailyActivityRequest } from '@nexus/types';
import * as energyApi from '../../src/api/energy.api';
import { healthDiagnostic, healthStatus, readDailyHealth, type HealthStatus } from '../../src/lib/health-connect';
import {
  isHealthSyncEnabled,
  lastHealthPush,
  pushHealthActivity,
  readHealthLog,
  recordHealthLocally,
  type HealthReadLogEntry,
} from '../../src/offline/health-sync';
import { canReachPc } from '../../src/offline/can-reach-pc';
import { openWatchApp } from '../../src/lib/watch-app';
import { formatShortDate, formatSleep } from '../../src/lib/display';
import { todayDateKey } from '../../src/lib/format';
import { useUiStore } from '../../src/store/ui.store';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';
import { formatDate, formatNumber } from '../../src/i18n/format';

type DayLine = Omit<DailyActivityInput, 'date'> & { date: string };

const fr = (value: number) => formatNumber(value);

// One day in words; "—" for what the watch didn't publish.
function describe(day: DayLine): string {
  const parts: string[] = [];
  if (day.steps != null) parts.push(L().energie.activity.steps(fr(day.steps)));
  if (day.totalKcal != null) parts.push(L().energie.activity.totalKcal(fr(day.totalKcal)));
  if (day.activeKcal != null) parts.push(L().energie.activity.activeKcal(fr(day.activeKcal)));
  if (day.restingHeartRate != null) parts.push(L().energie.activity.restingHr(day.restingHeartRate));
  if (day.sleepMinutes != null) parts.push(L().energie.activity.sleep(formatSleep(day.sleepMinutes)));
  return parts.length > 0 ? parts.join(' · ') : '—';
}

// Story 13.2 follow-up (Mel: "nowhere to check what is shared") — what
// Health Connect holds on the phone, and what NEXUS received.
export default function HealthDataScreen() {
  const theme = useTheme();
  const today = todayDateKey();
  const hasPc = useUiStore((state) => state.pcBaseUrl) !== null;
  const [status, setStatus] = useState<HealthStatus | null>(null);
  const [diagnostic, setDiagnostic] = useState<string | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [lastPush, setLastPush] = useState<number | null>(null);
  const [local, setLocal] = useState<PutDailyActivityRequest | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [readLog, setReadLog] = useState<HealthReadLogEntry[]>([]);
  const server = useQuery({
    queryKey: ['activity', 'daily'],
    queryFn: () => energyApi.listActivity(30),
    enabled: hasPc,
  });

  const refreshStatus = useCallback(async () => {
    const next = await healthStatus();
    setStatus(next);
    setDiagnostic(next === 'available' ? null : await healthDiagnostic());
    setEnabled(await isHealthSyncEnabled());
    setLastPush(await lastHealthPush());
    setReadLog(await readHealthLog());
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  async function readNow(): Promise<void> {
    setReading(true);
    setMessage(null);
    try {
      const data = await readDailyHealth(14);
      setLocal(data);
      if (!data) {
        setMessage(L().energie.activity.unreadable);
      } else if (data.days.length === 0 && (data.weights ?? []).length === 0) {
        setMessage(L().energie.activity.empty);
      } else if (enabled) {
        // Mel, 2026-10-01: what the Accueil shows comes from the phone's copy —
        // updated here too, so this screen and the Accueil never disagree.
        await recordHealthLocally({ force: true });
        const result = canReachPc() ? await pushHealthActivity({ force: true }) : 'local';
        setMessage(
          result === 'pushed'
            ? L().energie.activity.pushed
            : result === 'local'
              ? L().energie.activity.local
              : result === 'failed'
                ? L().energie.activity.failed
                : null,
        );
        if (hasPc) await server.refetch();
      } else {
        setMessage(L().energie.activity.notConnected);
      }
    } finally {
      setReading(false);
      await refreshStatus();
    }
  }

  const statusText =
    status === null
      ? '…'
      : status === 'available'
        ? enabled
          ? L().energie.activity.connected(
              lastPush ? formatDate(lastPush, { dateStyle: 'short', timeStyle: 'short' }) : null,
            )
          : L().energie.activity.available
        : status === 'not-installed'
          ? L().energie.activity.notInstalled
          : status === 'update-required'
            ? L().energie.activity.updateRequired
            : L().energie.activity.unavailable;

  const card = [styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }];
  return (
    <>
      <Stack.Screen options={{ title: L().energie.activity.title }} />
      <ScrollView
        style={{ backgroundColor: theme.colors.surfaceBase }}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={server.isRefetching} onRefresh={() => void server.refetch()} />}
      >
        <View style={card}>
          <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>Health Connect</Text>
          <Text style={[styles.text, { color: theme.colors.inkSecondary }]}>{statusText}</Text>
          {diagnostic ? <Text style={[styles.hint, { color: theme.colors.inkDisabled }]}>{diagnostic}</Text> : null}
          <Pressable
            accessibilityRole="button"
            disabled={reading || status !== 'available'}
            style={[
              styles.button,
              { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md },
              (reading || status !== 'available') && styles.disabled,
            ]}
            onPress={() => void readNow()}
          >
            <Text style={[styles.buttonText, { color: theme.colors.accentForeground }]}>
              {reading ? L().energie.activity.reading : L().energie.activity.readNow}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            style={[
              styles.button,
              { borderWidth: 1, borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md },
            ]}
            onPress={() => {
              const opened = openWatchApp();
              setMessage(opened ? L().energie.activity.watchOpened(opened) : L().energie.activity.noWatch);
            }}
          >
            <Text style={[styles.buttonText, { color: theme.colors.inkPrimary }]}>
              {L().energie.activity.openWatch}
            </Text>
          </Pressable>
          {message ? (
            <Text accessibilityLiveRegion="polite" style={[styles.text, { color: theme.colors.inkSecondary }]}>
              {message}
            </Text>
          ) : null}
        </View>

        {local ? (
          <View style={card}>
            <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().energie.activity.onPhone}</Text>
            {local.days.length === 0 ? (
              <Text style={[styles.text, { color: theme.colors.inkDisabled }]}>{L().energie.activity.noActivity}</Text>
            ) : null}
            {[...local.days].reverse().map((day) => (
              <Text key={day.date} style={[styles.row, { color: theme.colors.inkSecondary }]}>
                <Text style={{ color: theme.colors.inkPrimary }}>{formatShortDate(day.date, today)}</Text> ·{' '}
                {describe(day)}
              </Text>
            ))}
            {(local.weights ?? []).map((weight) => (
              <Text key={`w-${weight.date}`} style={[styles.row, { color: theme.colors.inkSecondary }]}>
                <Text style={{ color: theme.colors.inkPrimary }}>{formatShortDate(weight.date, today)}</Text> ·{' '}
                {L().energie.activity.weighIn(
                  String(Math.round(weight.weightKg * 100) / 100).replace('.', L().common.decimal),
                )}
              </Text>
            ))}
          </View>
        ) : null}

        {readLog.length > 0 ? (
          <View style={card}>
            <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().energie.activity.readLog}</Text>
            <Text style={[styles.hint, { color: theme.colors.inkDisabled }]}>{L().energie.activity.readLogHint}</Text>
            {readLog.map((entry) => (
              <Text key={entry.at} style={[styles.row, { color: theme.colors.inkSecondary }]}>
                <Text style={{ color: theme.colors.inkPrimary }}>
                  {formatDate(entry.at, { dateStyle: 'short', timeStyle: 'short' })}
                </Text>
                {entry.forced ? L().energie.activity.forced : L().energie.activity.auto}
                {entry.error
                  ? L().energie.activity.error(entry.error)
                  : L().energie.activity.readKept(
                      entry.read != null ? fr(entry.read) : '—',
                      entry.before != null ? fr(entry.before) : '—',
                      entry.after != null ? fr(entry.after) : '—',
                      entry.rows,
                    )}
                {entry.aggregate != null && entry.read != null && entry.aggregate !== entry.read
                  ? L().energie.activity.aggregate(fr(entry.aggregate))
                  : ''}
                {entry.cappedFrom != null ? L().energie.activity.cappedFrom(fr(entry.cappedFrom)) : ''}
                {(entry.sources ?? []).map(
                  (source) =>
                    `\n   ${source.origin} : ${fr(source.steps)}${source.raw > source.steps + 50 ? L().energie.activity.beforeDuplicates(fr(source.raw)) : ''}`,
                )}
              </Text>
            ))}
          </View>
        ) : null}

        <View style={card}>
          <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().energie.activity.received}</Text>
          {!hasPc ? (
            <Text style={[styles.text, { color: theme.colors.inkDisabled }]}>{L().energie.activity.signIn}</Text>
          ) : server.isLoading ? (
            <Text style={[styles.text, { color: theme.colors.inkDisabled }]}>{L().common.loading}</Text>
          ) : server.isError ? (
            <Text style={[styles.text, { color: theme.colors.danger }]}>{L().energie.activity.loadFailed}</Text>
          ) : (server.data ?? []).length === 0 ? (
            <Text style={[styles.text, { color: theme.colors.inkDisabled }]}>{L().energie.activity.nothing}</Text>
          ) : (
            (server.data ?? []).map((row) => (
              <Text key={row.date} style={[styles.row, { color: theme.colors.inkSecondary }]}>
                <Text style={{ color: theme.colors.inkPrimary }}>{formatShortDate(row.date, today)}</Text> ·{' '}
                {describe(row)}
              </Text>
            ))
          )}
        </View>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: 16,
    paddingBottom: 48,
    gap: 12,
  },
  card: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    gap: 6,
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
  },
  text: {
    fontSize: 14,
  },
  hint: {
    fontSize: 12,
  },
  row: {
    fontSize: 13,
    lineHeight: 19,
  },
  button: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  buttonText: {
    fontWeight: '600',
  },
  disabled: {
    opacity: 0.5,
  },
});
