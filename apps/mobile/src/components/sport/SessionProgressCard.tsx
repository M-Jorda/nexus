import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { WorkoutLog } from '@nexus/types';
import { routineSeries, type SessionMeasure } from '../../lib/session-progress';
import { isInProgress } from '../../lib/training-format';
import { useSessionMeasureStore } from '../../store/session-measure.store';
import { MeasurePill } from './MeasurePill';
import { SessionChart, SessionLegend } from './SessionChart';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';
import { liveLabels } from '../../i18n/labels';

const TITLES = liveLabels<SessionMeasure>(
  ['volume', 'force', 'percent'],
  (measure) => L().sport.bits.measures[measure],
);

// Sport → Séances (Story 15.4): the larger version of the Accueil chart, same
// measure (shared, remembered). Nothing until a session is finished.
export function SessionProgressCard({ workouts }: { workouts: WorkoutLog[] }) {
  const theme = useTheme();
  const measure = useSessionMeasureStore((state) => state.measure);
  const series = useMemo(() => routineSeries(workouts, measure), [workouts, measure]);
  const anyFinished = workouts.some(
    (workout) =>
      !isInProgress(workout) && workout.exercises.some((entry) => entry.sets.some((set) => set.completedAt !== null)),
  );
  if (!anyFinished) return null;

  return (
    <View
      style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
    >
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.colors.inkPrimary }]}>
          {TITLES[measure]}
        </Text>
        <MeasurePill />
      </View>
      {series.length > 0 ? (
        <>
          <SessionChart series={series} height={140} guides minSpan={measure === 'percent' ? 20 : 0} />
          <SessionLegend series={series} measure={measure} />
        </>
      ) : (
        <Text style={[styles.empty, { color: theme.colors.inkSecondary }]}>{L().sport.bits.noData}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    gap: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
  },
  empty: {
    fontSize: 13,
  },
});
