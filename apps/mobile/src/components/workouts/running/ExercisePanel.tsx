import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { WorkoutExercise, WorkoutSet } from '@nexus/types';
import type { SetField } from '../../../lib/set-fields';
import { FIELD_INPUT, fieldTexts } from '../SetRow';
import { indexColumn, numberFields } from './RunningSet';
import { CoachLine } from './CoachLine';
import { lastTimeLine } from './summaries';
import { useTheme } from '../../../theme/useTheme';
import { Icon } from '../../ui/Icon';
import { L } from '../../../i18n';

// One exercise on the running screen: its name, the coach's line, the table of
// all its sets, "+ Série" and last time's sets.
export function ExercisePanel({
  entry,
  previous,
  fields,
  assist,
  tag,
  activeSetId,
  renderSet,
  clock,
  onOpenMenu,
  onOpenProgress,
  onAddSet,
  onExplainCoach,
  onDismissCoach,
}: {
  entry: WorkoutExercise;
  previous: WorkoutSet[];
  fields: readonly SetField[];
  assist: boolean;
  // Total aimed at, EMOM.
  tag: string;
  activeSetId: string | null;
  renderSet: (entry: WorkoutExercise, set: WorkoutSet, index: number, layout: 'table') => ReactNode;
  // The chrono, under the active row.
  clock: ReactNode;
  onOpenMenu: () => void;
  onOpenProgress: () => void;
  onAddSet: () => void;
  onExplainCoach: () => void;
  onDismissCoach: () => void;
}) {
  const theme = useTheme();
  const signed = entry.exercise.trackingType === 'BODYWEIGHT_REPS' || entry.exercise.trackingType === 'DURATION';
  const lastTime = lastTimeLine(previous, entry);
  const clockAfter = entry.sets.some((set) => set.id === activeSetId) ? activeSetId : entry.sets.at(-1)?.id;

  return (
    <View style={styles.panel}>
      <View style={styles.header}>
        <View style={styles.title}>
          <Text accessibilityRole="header" numberOfLines={2} style={[styles.name, { color: theme.colors.inkPrimary }]}>
            {entry.exercise.name}
          </Text>
          {tag ? <Text style={[styles.tag, { color: theme.colors.inkSecondary }]}>{tag}</Text> : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().sport.exerciseRow.progressOf(entry.exercise.name)}
          style={styles.iconButton}
          onPress={onOpenProgress}
        >
          <Icon name="chart" size={20} color={theme.colors.inkSecondary} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().sport.exerciseRow.optionsOf(entry.exercise.name)}
          style={styles.iconButton}
          onPress={onOpenMenu}
        >
          <Text style={[styles.more, { color: theme.colors.inkSecondary }]}>⋯</Text>
        </Pressable>
      </View>

      <CoachLine key={entry.id} exercise={entry.exercise} onExplain={onExplainCoach} onDismiss={onDismissCoach} />

      <View style={[styles.table, { backgroundColor: theme.colors.surfaceRaised }]}>
        <View style={styles.titles} importantForAccessibility="no-hide-descendants">
          <Text style={[styles.columnTitle, { width: indexColumn(fields), color: theme.colors.inkSecondary }]}>#</Text>
          {numberFields(fields).map((key) => (
            <Text
              key={key}
              numberOfLines={1}
              style={[styles.columnTitle, { flex: FIELD_INPUT[key].flex, color: theme.colors.inkSecondary }]}
            >
              {key === 'load' && signed
                ? assist
                  ? L().sport.setRow.assistTitle
                  : L().sport.setRow.weightTitle
                : fieldTexts(key, fields.includes('hold'), entry.exercise.settings?.loadUnit).title}
            </Text>
          ))}
          <View style={styles.checkSpace} />
        </View>
        {entry.sets.map((set, index) => (
          <View key={set.id}>
            {renderSet(entry, set, index, 'table')}
            {set.id === clockAfter ? clock : null}
          </View>
        ))}
        <Pressable accessibilityRole="button" style={styles.addSet} onPress={onAddSet}>
          <Text style={[styles.addSetText, { color: theme.colors.accentText }]}>{L().sport.exerciseRow.addSet}</Text>
        </Pressable>
      </View>

      {lastTime ? (
        <Text style={[styles.lastTime, { color: theme.colors.inkSecondary }]}>
          {L().sport.labels.lastTime(lastTime)}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, paddingLeft: 4 },
  name: { fontSize: 22, fontWeight: '800' },
  tag: { fontSize: 13, fontVariant: ['tabular-nums'] },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  more: { fontSize: 22 },
  table: { borderRadius: 14, paddingHorizontal: 8, paddingTop: 10, paddingBottom: 2, gap: 4 },
  titles: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  columnTitle: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4, textAlign: 'center' },
  checkSpace: { width: 48 },
  addSet: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  addSetText: { fontSize: 14, fontWeight: '600' },
  lastTime: { fontSize: 13, paddingHorizontal: 4 },
});
