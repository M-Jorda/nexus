import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { bestHoldPoints, exerciseRecords, sectionMode } from '@nexus/types';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import * as trainingRepo from '../../src/offline/training-repo';
import { TRAINING_KEY } from '../../src/hooks/useTraining';
import { buildProgress, formatMetricValue, METRIC_LABELS, metricFor } from '../../src/lib/progression';
import { withLoadUnit } from '../../src/lib/units';
import { formatShortDate, formatWorkoutSet } from '../../src/lib/training-format';
import { todayDateKey } from '../../src/lib/format';
import { ProgressChart } from '../../src/components/workouts/ProgressChart';
import { MusclesEditor } from '../../src/components/workouts/MusclesEditor';
import { ExerciseDemo } from '../../src/components/workouts/ExerciseDemo';
import { ExerciseSettingsCard } from '../../src/components/workouts/ExerciseSettingsCard';
import { ExerciseRecordsCard } from '../../src/components/workouts/ExerciseRecordsCard';
import { ExerciseActionsCard } from '../../src/components/workouts/ExerciseActionsCard';
import { ExerciseCoachCard } from '../../src/components/workouts/ExerciseCoachCard';
import { EntryRow } from '../../src/components/ui/EntryRow';
import { SkeletonRow } from '../../src/components/ui/SkeletonRow';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

// Story 12.6 — Exercise Progression (FR-31): the metric's curve and every
// session with this exercise. Computed from the local mirror, so offline too.
// Story 32.1: the sheet reads top to bottom as settings, history and progression
// (curve, records, last sessions), quick actions, then the cards it already had.
const LAST_SESSIONS = 5;

export default function ExerciseProgressionScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string | string[]; from?: string }>();
  const id = (Array.isArray(params.id) ? params.id[0] : params.id) ?? '';
  const { data, isLoading, isError, refetch } = useQuery({
    // A key of its own since Story 30.2: the phone's saved cache holds the
    // older shape, without `all` and `skill`.
    queryKey: [...TRAINING_KEY, 'exercise-sections', id],
    queryFn: () => trainingRepo.exerciseHistory(id),
    enabled: id.length > 0,
  });

  const exercise = data?.exercise ?? null;
  const metric = exercise ? metricFor(exercise.trackingType) : null;
  const points = exercise && data ? buildProgress(exercise.trackingType, data.sessions) : [];
  // Story 30.2: a skill's best hold, on its own curve.
  const holds = data ? bestHoldPoints(data.skill) : [];
  const bestByWorkout = new Map(points.map((point) => [point.workoutId, point.value]));
  const today = todayDateKey();
  const [showAll, setShowAll] = useState(false);
  const records = exercise && data ? exerciseRecords(exercise.trackingType, data.sessions) : [];
  const sessionsShown = data ? (showAll ? data.all : data.all.slice(0, LAST_SESSIONS)) : [];

  return (
    <>
      <Stack.Screen options={{ title: exercise?.name ?? L().sport.bits.progression }} />
      <ScrollView style={{ backgroundColor: theme.colors.surfaceBase }} contentContainerStyle={styles.content}>
        {isLoading ? (
          <SkeletonRow />
        ) : isError ? (
          <Text
            accessibilityRole="button"
            style={[styles.message, { color: theme.colors.inkSecondary }]}
            onPress={() => void refetch()}
          >
            {L().sport.bits.readFailed}
          </Text>
        ) : !exercise || !metric ? (
          <Text style={[styles.message, { color: theme.colors.inkSecondary }]}>{L().sport.bits.noExercise}</Text>
        ) : (
          <>
            <ExerciseSettingsCard exercise={exercise} onChanged={() => void refetch()} />
            {points.length > 0 || holds.length === 0 ? (
              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline },
                ]}
              >
                <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
                  {METRIC_LABELS[metric].toUpperCase()}
                </Text>
                <ProgressChart metric={metric} points={points} loadUnit={exercise.settings?.loadUnit} />
              </View>
            ) : null}
            {holds.length > 0 ? (
              <View
                style={[
                  styles.card,
                  styles.holds,
                  { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline },
                ]}
              >
                <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
                  {L().sport.progression.bestHold}
                </Text>
                <ProgressChart metric="MAX_DURATION_SEC" points={holds} />
              </View>
            ) : null}
            <ExerciseRecordsCard records={records} loadUnit={exercise.settings?.loadUnit} />
            <ExerciseActionsCard exercise={exercise} />
            <ExerciseCoachCard exercise={exercise} onChanged={() => void refetch()} />
            <ExerciseDemo exercise={exercise} onChanged={() => void refetch()} />
            <MusclesEditor exercise={exercise} onChanged={() => void refetch()} />
            <Text style={[styles.label, styles.history, { color: theme.colors.inkSecondary }]}>
              {L().sport.exerciseSheet.lastTitle}
            </Text>
            {sessionsShown.map((session) => {
              const best = bestByWorkout.get(session.workoutId);
              return (
                <EntryRow
                  key={session.workoutId}
                  height={72}
                  onPress={() =>
                    // Back to the session we came from rather than a second copy of it.
                    params.from === `workout:${session.workoutId}`
                      ? router.back()
                      : router.push({
                          pathname: '/workouts/[id]',
                          params: { id: session.workoutId, from: `exercise:${id}` },
                        })
                  }
                >
                  <Text style={[styles.rowTitle, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                    {formatShortDate(session.date, today)} · {session.name}
                    {best !== undefined
                      ? ` · ${withLoadUnit(exercise.settings?.loadUnit, () => formatMetricValue(metric, best))}`
                      : ''}
                  </Text>
                  <Text style={[styles.rowMeta, { color: theme.colors.inkSecondary }]} numberOfLines={2}>
                    {withLoadUnit(exercise.settings?.loadUnit, () =>
                      session.sets
                        .map((set) => formatWorkoutSet(set, exercise.trackingType, sectionMode(set.section)))
                        .join(' · '),
                    )}
                  </Text>
                </EntryRow>
              );
            })}
            {data!.all.length > LAST_SESSIONS ? (
              <Pressable accessibilityRole="button" style={styles.more} onPress={() => setShowAll((value) => !value)}>
                <Text style={[styles.moreText, { color: theme.colors.accentText }]}>
                  {showAll ? L().common.close : L().sport.exerciseSheet.allHistory(data!.all.length)}
                </Text>
              </Pressable>
            ) : null}
          </>
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: 16,
    paddingBottom: 48,
  },
  card: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  label: {
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.5,
  },
  holds: {
    marginTop: 12,
  },
  more: {
    paddingVertical: 12,
  },
  moreText: {
    fontSize: 14,
    fontWeight: '600',
  },
  history: {
    marginTop: 20,
    marginBottom: 4,
  },
  message: {
    fontSize: 15,
    padding: 24,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  rowMeta: {
    fontSize: 13,
  },
});
