import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { EnergyEstimateResponse } from '@nexus/types';
import { dayAndDate, formatSleep, formatNumber } from '../../lib/display';
import { pastDays } from '../../lib/energy-days';
import { todayDateKey } from '../../lib/format';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Santé → Poids → MONTRE (Story 15.5, DL-V2-18: the watch data lives in
// Poids, no tab of its own). The last 7 days from the energy estimate; the
// sync / diagnostic screen stays one tap away.
export function WatchWeekSection({
  estimate,
  hasPc,
}: {
  estimate: EnergyEstimateResponse | undefined;
  hasPc: boolean;
}) {
  const theme = useTheme();
  const router = useRouter();
  const today = todayDateKey();
  const days = estimate ? pastDays(estimate.days, today).slice(-7).reverse() : [];
  const hasData = days.some((day) => day.steps !== null || day.sleepMinutes !== null || day.watchKcal !== null);

  return (
    <View style={styles.section}>
      <Text style={[styles.title, { color: theme.colors.inkSecondary }]}>{L().energie.watch.title}</Text>
      {!hasPc ? (
        <Text style={[styles.text, { color: theme.colors.inkSecondary }]}>{L().energie.watch.signIn}</Text>
      ) : !hasData ? (
        <Text style={[styles.text, { color: theme.colors.inkSecondary }]}>{L().energie.watch.nothing}</Text>
      ) : (
        days.map((day) => {
          const active = day.activitySource === 'steps' ? `+${formatNumber(day.activityKcal)} kcal` : '—';
          const steps = day.steps !== null ? L().energie.activity.steps(formatNumber(day.steps)) : '—';
          const sleep = day.sleepMinutes !== null ? formatSleep(day.sleepMinutes) : '—';
          return (
            <View
              key={day.date}
              accessible
              accessibilityLabel={L().energie.watch.day(dayAndDate(day.date), steps, sleep, active)}
              style={[styles.row, { borderBottomColor: theme.colors.borderHairline }]}
            >
              <Text style={[styles.date, { color: theme.colors.inkSecondary }]}>{dayAndDate(day.date)}</Text>
              <Text style={[styles.cell, { color: theme.colors.inkPrimary }]}>{steps}</Text>
              <Text style={[styles.cell, { color: theme.colors.inkPrimary }]}>{sleep}</Text>
              <Text style={[styles.cell, { color: theme.colors.inkPrimary }]}>{active}</Text>
            </View>
          );
        })
      )}
      <Pressable accessibilityRole="button" style={styles.link} onPress={() => router.push('/health/activity')}>
        <Text style={[styles.linkText, { color: theme.colors.accentText }]}>{L().energie.watch.details}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginHorizontal: 16,
    marginBottom: 16,
  },
  title: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.32,
    marginBottom: 4,
  },
  text: {
    fontSize: 13,
    paddingVertical: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    borderBottomWidth: 1,
    gap: 6,
  },
  date: {
    width: 64,
    fontSize: 12,
  },
  cell: {
    flex: 1,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  link: {
    minHeight: 48,
    justifyContent: 'center',
  },
  linkText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
