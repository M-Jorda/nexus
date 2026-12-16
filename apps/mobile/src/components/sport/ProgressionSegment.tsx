import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useWorkoutsList } from '../../hooks/useTraining';
import { exerciseHistories, exerciseSummaries, recentRecords, type ExerciseTrend } from '../../lib/sport-insights';
import { formatShortDate } from '../../lib/training-format';
import { todayDateKey } from '../../lib/format';
import { ArrangeableStack } from '../ui/ArrangeableStack';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

const TREND: Record<ExerciseTrend, { mark: string; readonly word: string }> = {
  up: {
    mark: '↗',
    get word() {
      return L().sport.progression.up;
    },
  },
  flat: {
    mark: '→',
    get word() {
      return L().sport.progression.flat;
    },
  },
  down: {
    mark: '↘',
    get word() {
      return L().sport.progression.down;
    },
  },
  stall: {
    mark: '⏸',
    get word() {
      return L().sport.progression.stall;
    },
  },
};

// Mel, 2026-10-21 — Sport → Progression (replaces Sorties): the records of
// the month and every exercise of these 8 weeks with its last best and its
// 4-week trend; a tap opens its curve.
export function ProgressionSegment() {
  const theme = useTheme();
  const router = useRouter();
  const { data: workouts } = useWorkoutsList();
  const today = todayDateKey();
  const { records, exercises } = useMemo(() => {
    const histories = exerciseHistories(workouts ?? []);
    return { records: recentRecords(histories, today), exercises: exerciseSummaries(histories, today) };
  }, [workouts, today]);
  const ink = { color: theme.colors.inkPrimary };
  const soft = { color: theme.colors.inkSecondary };
  const card = [styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }];
  const tone: Record<ExerciseTrend, string> = {
    up: theme.colors.success,
    flat: theme.colors.inkSecondary,
    down: theme.colors.warning,
    stall: theme.colors.warning,
  };
  const openExercise = (id: string) => router.push({ pathname: '/exercises/[id]', params: { id } });

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <ArrangeableStack
        storageKey="sport.progression"
        cards={[
          {
            id: 'records',
            name: L().sport.progression.records,
            node: (
              <View style={card}>
                <Text accessibilityRole="header" style={[styles.title, ink]}>
                  {L().sport.progression.recordsTitle}
                </Text>
                {records.length === 0 ? (
                  <Text style={[styles.hint, soft]}>{L().sport.progression.noRecord}</Text>
                ) : (
                  records.map((record) => (
                    <Pressable
                      key={record.exerciseId}
                      accessibilityRole="button"
                      accessibilityLabel={L().sport.progression.recordLabel(record.name, record.date, record.text)}
                      onPress={() => openExercise(record.exerciseId)}
                      style={styles.line}
                    >
                      <Text style={[styles.name, ink]} numberOfLines={1}>
                        🏆 {record.name}
                      </Text>
                      <Text style={[styles.detail, soft]}>
                        {formatShortDate(record.date, today)} · {record.text}
                      </Text>
                    </Pressable>
                  ))
                )}
              </View>
            ),
          },
          {
            id: 'exercises',
            name: L().sport.progression.exercises,
            node: (
              <View style={card}>
                <Text accessibilityRole="header" style={[styles.title, ink]}>
                  {L().sport.progression.exercisesTitle}
                </Text>
                <Text style={[styles.hint, soft]}>{L().sport.progression.trendHint}</Text>
                {exercises.length === 0 ? (
                  <Text style={[styles.hint, soft]}>{L().sport.progression.noExercise}</Text>
                ) : (
                  exercises.map(({ exercise, last, trend, lastDate, stall }) => (
                    <Pressable
                      key={exercise.id}
                      accessibilityRole="button"
                      accessibilityLabel={`${exercise.name}, ${last}${trend ? `, ${TREND[trend].word}` : ''}`}
                      onPress={() => openExercise(exercise.id)}
                      style={styles.line}
                    >
                      <View style={styles.row}>
                        <Text style={[styles.name, ink]} numberOfLines={1}>
                          {exercise.name}
                        </Text>
                        {trend ? (
                          <Text style={[styles.trend, { color: tone[trend] }]}>
                            {TREND[trend].mark} {TREND[trend].word}
                          </Text>
                        ) : null}
                      </View>
                      <Text style={[styles.detail, soft]}>
                        {formatShortDate(lastDate, today)} · {last}
                        {stall ? ` · ${stall}` : ''}
                      </Text>
                    </Pressable>
                  ))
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
  line: { paddingVertical: 4, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontSize: 14, fontWeight: '600' },
  trend: { fontSize: 12, fontWeight: '700' },
  detail: { fontSize: 12 },
});
