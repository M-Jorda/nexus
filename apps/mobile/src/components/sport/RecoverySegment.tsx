import { useMemo } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useWorkoutsList } from '../../hooks/useTraining';
import { stallAdvice } from '@nexus/types';
import { useActivityDays, useEnergyEstimate } from '../../hooks/useWeight';
import { useWatchSync } from '../../hooks/useWatchSync';
import {
  RESTING_HR_RISE,
  exerciseHistories,
  exerciseSummaries,
  recentSoreness,
  recoveryNights,
  restingHeart,
  weekBalance,
} from '../../lib/sport-insights';
import { formatShortDate } from '../../lib/training-format';
import { todayDateKey } from '../../lib/format';
import { addDaysKey } from '../../lib/week';
import { ArrangeableStack } from '../ui/ArrangeableStack';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';
import { formatNumber } from '../../i18n/format';

// A night's bar is full at this many hours.
const NIGHT_SCALE_MIN = 9 * 60;

// « 7,5 » (French), « 7.5 » (English): hours to the tenth.
const tenths = (value: number) => {
  const rounded = Math.round(value * 10) / 10;
  return formatNumber(rounded, Number.isInteger(rounded) ? 0 : 1);
};

const hours = (minutes: number) => `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;

// Mel, 2026-10-21 — Sport → Récupération (replaces Activité): the nights,
// the resting heart rate against its usual, the soreness noted and the
// exercises that stall — what says whether to push or ease off. Pulling
// down reads the watch.
export function RecoverySegment() {
  const theme = useTheme();
  const router = useRouter();
  const today = todayDateKey();
  const watch = useWatchSync();
  const { data: days = [] } = useActivityDays(addDaysKey(today, -34), today);
  const { data: workouts } = useWorkoutsList();
  const { data: estimate } = useEnergyEstimate({ enabled: true });
  const nights = useMemo(() => recoveryNights(days, today), [days, today]);
  const heart = useMemo(() => restingHeart(days, today), [days, today]);
  const soreness = useMemo(() => recentSoreness(workouts ?? [], today), [workouts, today]);
  const stalls = useMemo(
    () => exerciseSummaries(exerciseHistories(workouts ?? []), today).filter((summary) => summary.stall !== null),
    [workouts, today],
  );
  const ink = { color: theme.colors.inkPrimary };
  const soft = { color: theme.colors.inkSecondary };
  const card = [styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }];

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={watch.syncing} onRefresh={() => void watch.sync()} />}
    >
      <ArrangeableStack
        storageKey="sport.recuperation"
        cards={[
          {
            id: 'nights',
            name: L().sport.recovery.nights,
            node: (
              <View style={card}>
                <Text accessibilityRole="header" style={[styles.title, ink]}>
                  {L().sport.recovery.nightsTitle}
                </Text>
                <Text style={[styles.hint, soft]}>
                  {nights.averageMinutes !== null
                    ? L().sport.recovery.nightsAverage(hours(nights.averageMinutes))
                    : L().sport.recovery.nightsNone}
                </Text>
                <View style={styles.bars}>
                  {nights.nights.map(({ date, minutes }) => (
                    <View
                      key={date}
                      accessible
                      accessibilityLabel={`${formatShortDate(date, today)} : ${minutes !== null ? hours(minutes) : L().sport.recovery.noReading}`}
                      style={styles.barColumn}
                    >
                      <View style={[styles.barTrack, { backgroundColor: theme.colors.surfaceOverlay }]}>
                        {minutes !== null ? (
                          <View
                            style={[
                              styles.barFill,
                              {
                                height: `${Math.min(1, minutes / NIGHT_SCALE_MIN) * 100}%`,
                                backgroundColor: minutes >= 7 * 60 ? theme.colors.success : theme.colors.warning,
                              },
                            ]}
                          />
                        ) : null}
                      </View>
                      <Text style={[styles.barLabel, soft]}>
                        {minutes !== null ? tenths(minutes / 60) : '–'}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            ),
          },
          {
            id: 'heart',
            name: L().sport.recovery.heart,
            node: (
              <View style={card}>
                <Text accessibilityRole="header" style={[styles.title, ink]}>
                  {L().sport.recovery.heart}
                </Text>
                {heart.latest === null ? (
                  <Text style={[styles.hint, soft]}>{L().sport.recovery.heartNone}</Text>
                ) : (
                  <>
                    <Text
                      style={[styles.big, { color: heart.raised ? theme.colors.warning : theme.colors.inkPrimary }]}
                    >
                      {heart.latest} bpm
                    </Text>
                    <Text style={[styles.hint, soft]}>
                      {heart.usual === null
                        ? L().sport.recovery.heartSoon
                        : heart.raised
                          ? L().sport.recovery.heartRaised(heart.usual)
                          : L().sport.recovery.heartUsual(heart.usual, RESTING_HR_RISE)}
                    </Text>
                  </>
                )}
              </View>
            ),
          },
          {
            id: 'soreness',
            name: L().sport.recovery.sorenessName,
            node: (
              <View style={card}>
                <Text accessibilityRole="header" style={[styles.title, ink]}>
                  {L().sport.recovery.sorenessTitle}
                </Text>
                {soreness.length === 0 ? (
                  <Text style={[styles.hint, soft]}>
                    {L().sport.recovery.sorenessNone}
                  </Text>
                ) : (
                  soreness.map((entry) => (
                    <Pressable
                      key={entry.id}
                      accessibilityRole="button"
                      onPress={() => router.push(`/workouts/${entry.id}`)}
                      style={styles.line}
                    >
                      <Text style={[styles.name, ink]} numberOfLines={1}>
                        {entry.name}
                      </Text>
                      <Text
                        style={[
                          styles.detail,
                          { color: entry.level >= 2 ? theme.colors.warning : theme.colors.inkSecondary },
                        ]}
                      >
                        {formatShortDate(entry.date, today)} · {entry.level}/3, {L().sport.recovery.soreness[entry.level] ?? ''}
                        {entry.note ? ` · ${entry.note}` : ''}
                      </Text>
                    </Pressable>
                  ))
                )}
              </View>
            ),
          },
          {
            id: 'stalls',
            name: L().sport.recovery.stalls,
            node: (
              <View style={card}>
                <Text accessibilityRole="header" style={[styles.title, ink]}>
                  {L().sport.recovery.stalls}
                </Text>
                {stalls.length === 0 ? (
                  <Text style={[styles.hint, soft]}>{L().sport.recovery.stallsNone}</Text>
                ) : (
                  <>
                    <Text style={[styles.hint, soft]}>
                      {stallAdvice(estimate ? weekBalance(estimate.days, today) : null)}
                    </Text>
                    {stalls.map(({ exercise, stall }) => (
                      <Pressable
                        key={exercise.id}
                        accessibilityRole="button"
                        onPress={() => router.push({ pathname: '/exercises/[id]', params: { id: exercise.id } })}
                        style={styles.line}
                      >
                        <Text style={[styles.name, ink]} numberOfLines={1}>
                          ⏸ {exercise.name}
                        </Text>
                        <Text style={[styles.detail, soft]}>{stall}</Text>
                      </Pressable>
                    ))}
                  </>
                )}
              </View>
            ),
          },
        ]}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 8, paddingBottom: 32 },
  card: { marginHorizontal: 16, marginBottom: 12, padding: 12, borderRadius: 16, borderWidth: 1, gap: 8 },
  title: { fontSize: 15, fontWeight: '700' },
  hint: { fontSize: 12 },
  big: { fontSize: 26, fontWeight: '700' },
  line: { paddingVertical: 4, gap: 2 },
  name: { fontSize: 14, fontWeight: '600' },
  detail: { fontSize: 12 },
  bars: { flexDirection: 'row', gap: 6, height: 84, alignItems: 'flex-end' },
  barColumn: { flex: 1, alignItems: 'center', gap: 4, height: '100%' },
  barTrack: { flex: 1, width: '100%', borderRadius: 6, overflow: 'hidden', justifyContent: 'flex-end' },
  barFill: { width: '100%', borderRadius: 6 },
  barLabel: { fontSize: 11 },
});
