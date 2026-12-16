import { useEffect } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { sessionVerdict, type WorkoutExercise, type WorkoutLog } from '@nexus/types';
import { L } from '../../../i18n';
import type { ExerciseRecord } from '../../../lib/exercise-insights';
import { todayDateKey } from '../../../lib/format';
import { effortTone, formatShortDate } from '../../../lib/training-format';
import { useTheme } from '../../../theme/useTheme';
import { sorenessLabels } from '../FinishWorkoutSheet';
import { RecordsCard } from '../RecordsCard';
import { RecapCoach } from './RecapCoach';
import { RecapEvolution } from './RecapEvolution';
import { RecapLines } from './RecapLines';
import { RecapTiles, recapTiles } from './RecapTiles';
import { RecapXp } from './RecapXp';
import { sessionWhen } from './recap-format';
import { useSessionRecap } from './useSessionRecap';
import { Verdict } from './Verdict';

// Story 30.5 — a finished session read at a glance: records, the verdict
// against the last one of the same name, the totals, the muscles and the
// coach, one line per exercise. Shown on finishing and when opened later.
export function SessionRecap({
  workout,
  records,
  kcal,
  bpm,
  details,
  error,
  evolution,
  sectionName,
  onEvolution,
  onEditInfo,
  onDelete,
  onClose,
  onOpenProgress,
  onSaveSuperset,
}: {
  workout: WorkoutLog;
  records: ExerciseRecord[];
  kcal: number | null;
  // The session's mean heart rate, if any was measured.
  bpm: number | null;
  // The watch's lines: heart-rate readings, its own session.
  details: string[];
  error: string | null;
  // The comparison view is open (its title and « Revenir » are the header's).
  evolution: boolean;
  sectionName: (sectionId: string) => string;
  onEvolution: (open: boolean) => void;
  onEditInfo: () => void;
  onDelete: () => void;
  onClose: () => void;
  onOpenProgress: (exerciseId: string) => void;
  onSaveSuperset: (entries: WorkoutExercise[]) => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const t = L().sport.recap;
  const today = todayDateKey();
  const { previous, previousKcal, changes } = useSessionRecap(workout);
  const verdict = sessionVerdict(workout.exercises, changes);
  const date = previous ? formatShortDate(previous.date, today) : '';
  const tiles = recapTiles(workout, previous, kcal, previousKcal, bpm);
  const shown = evolution && previous !== null;

  useEffect(() => {
    if (!evolution) return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onEvolution(false);
      return true;
    });
    return () => back.remove();
  }, [evolution, onEvolution]);

  const secondary = { color: theme.colors.inkSecondary };
  const { perceivedEffort: effort, sorenessNote, note } = workout;
  // Absent from sessions read from an older server.
  const soreness = workout.soreness ?? null;
  const noted = [
    effort !== null ? L().sport.session.effort(effort) : t.noEffort,
    soreness !== null
      ? `${L().sport.session.soreness(sorenessLabels()[soreness]!.toLowerCase())}${sorenessNote ? ` (${sorenessNote})` : ''}`
      : t.noSoreness,
    note,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={[styles.flex, { paddingBottom: insets.bottom }]}>
      {shown ? (
        <RecapEvolution
          workout={workout}
          changes={changes}
          verdict={verdict}
          date={date}
          tiles={tiles}
          records={new Set(records.filter((record) => record.kind !== 'victory').map((record) => record.exerciseId))}
        />
      ) : null}
      {/* Kept mounted under the comparison: its scroll and unfolded lines stay. */}
      <View style={[styles.flex, shown && styles.hidden]}>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={[styles.when, secondary]}>{sessionWhen(workout, today)}</Text>
          <RecordsCard records={records} />
          {previous && changes.size > 0 ? (
            <View style={styles.verdict}>
              {verdict === null ? <View /> : <Verdict change={verdict} date={date} />}
              <Pressable accessibilityRole="button" style={styles.evolution} onPress={() => onEvolution(true)}>
                <Text style={[styles.link, { color: theme.colors.accentText }]}>{t.seeEvolution} ›</Text>
              </Pressable>
            </View>
          ) : null}
          <RecapXp workoutId={workout.id} />
          <RecapTiles tiles={tiles} />
          <RecapCoach workout={workout} />
          <RecapLines
            workout={workout}
            changes={changes}
            sectionName={sectionName}
            onOpenProgress={onOpenProgress}
            onSaveSuperset={onSaveSuperset}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${L().sport.session.infoLabel} : ${noted}`}
            style={[styles.info, { backgroundColor: theme.colors.surfaceRaised, borderRadius: theme.rounded.md }]}
            onPress={onEditInfo}
          >
            <Text style={[styles.infoText, secondary]}>
              {effort !== null ? <Text style={{ color: theme.colors[effortTone(effort)!] }}>● </Text> : null}
              {noted}
            </Text>
            <Text style={[styles.link, { color: theme.colors.accentText }]}>
              {effort === null || soreness === null ? t.add : L().sport.session.edit} ›
            </Text>
          </Pressable>
          {details.map((line) => (
            <Text key={line} style={[styles.detail, secondary]}>
              {line}
            </Text>
          ))}
          {error ? (
            <Text accessibilityLiveRegion="polite" style={[styles.detail, { color: theme.colors.danger }]}>
              {error}
            </Text>
          ) : null}
          <Pressable accessibilityRole="button" style={styles.delete} onPress={onDelete}>
            <Text style={[styles.deleteText, { color: theme.colors.danger }]}>{L().sport.session.delete}</Text>
          </Pressable>
        </ScrollView>
        <Pressable
          accessibilityRole="button"
          style={[styles.close, { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
          onPress={onClose}
        >
          <Text style={[styles.closeText, { color: theme.colors.accentForeground }]}>{t.close}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hidden: { display: 'none' },
  content: { paddingVertical: 12 },
  when: { fontSize: 13, marginHorizontal: 16, marginBottom: 10 },
  verdict: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 8,
    marginHorizontal: 16,
    marginBottom: 6,
  },
  evolution: { minHeight: 44, justifyContent: 'center' },
  link: { fontSize: 13, fontWeight: '600' },
  info: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    marginHorizontal: 12,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  infoText: { flex: 1, fontSize: 13 },
  detail: { fontSize: 13, marginHorizontal: 16, marginBottom: 8, fontVariant: ['tabular-nums'] },
  delete: { minHeight: 52, marginHorizontal: 16, justifyContent: 'center' },
  deleteText: { fontSize: 16, fontWeight: '600' },
  close: { minHeight: 50, marginHorizontal: 12, marginVertical: 8, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 16, fontWeight: '700' },
});
