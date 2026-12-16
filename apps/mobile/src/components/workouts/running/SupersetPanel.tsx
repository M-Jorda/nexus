import type { ReactNode, Ref } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { type WorkoutExercise, type WorkoutSet, sectionMode } from '@nexus/types';
import { FIELD_INPUT, fieldTexts } from '../SetRow';
import { CoachLine } from './CoachLine';
import { shortSet } from './summaries';
import { formatDurationInput, formatWorkoutSet } from '../../../lib/training-format';
import { withLoadUnit } from '../../../lib/units';
import { useTheme } from '../../../theme/useTheme';
import { Icon } from '../../ui/Icon';
import { L } from '../../../i18n';

// A superset on the running screen: one block per exercise, all visible, with
// a pill per round and the values of the current one; the block to do now has
// an orange border and the − / +.
export function SupersetPanel({
  entries,
  previousByEntry,
  tags,
  activeSetId,
  activeIndex,
  rests,
  activeRef,
  renderSet,
  clock,
  onSelect,
  onOpenMenu,
  onOpenProgress,
  onAddSet,
  onSupersetMenu,
  onExplainCoach,
  onDismissCoach,
}: {
  entries: WorkoutExercise[];
  previousByEntry: Map<string, WorkoutSet[]>;
  tags: Map<string, string>;
  activeSetId: string | null;
  // The round shown by the blocks not active.
  activeIndex: number;
  rests: { between: number; round: number | null };
  activeRef: Ref<View>;
  renderSet: (entry: WorkoutExercise, set: WorkoutSet, index: number, layout: 'block') => ReactNode;
  clock: ReactNode;
  onSelect: (set: WorkoutSet) => void;
  onOpenMenu: (entry: WorkoutExercise) => void;
  onOpenProgress: (entry: WorkoutExercise) => void;
  onAddSet: (entry: WorkoutExercise) => void;
  onSupersetMenu: () => void;
  onExplainCoach: (entry: WorkoutExercise) => void;
  onDismissCoach: (entry: WorkoutExercise) => void;
}) {
  const theme = useTheme();
  const restLine = [
    rests.between > 0 ? L().sport.running.between(formatDurationInput(rests.between)) : L().sport.running.chain,
    rests.round ? L().sport.running.afterRound(formatDurationInput(rests.round)) : null,
  ]
    .filter((part): part is string => part !== null)
    .join(' · ');

  return (
    <View style={styles.panel}>
      {entries.map((entry) => {
        const active = entry.sets.some((set) => set.id === activeSetId);
        const picked = entry.sets.findIndex((set) => set.id === activeSetId);
        const index = picked >= 0 ? picked : Math.min(activeIndex, entry.sets.length - 1);
        const set = entry.sets[index];
        const previous = previousByEntry.get(entry.id) ?? [];
        const last = previous[index] ?? previous.at(-1);
        const tag = tags.get(entry.id);
        return (
          <View
            key={entry.id}
            ref={active ? activeRef : undefined}
            collapsable={false}
            style={[
              styles.block,
              {
                backgroundColor: theme.colors.surfaceRaised,
                borderColor: active ? theme.colors.accent : theme.colors.surfaceRaised,
              },
            ]}
          >
            <View style={styles.header}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={L().sport.exerciseRow.progressOf(entry.exercise.name)}
                style={styles.nameButton}
                onPress={() => onOpenProgress(entry)}
              >
                <Text
                  numberOfLines={1}
                  style={[styles.name, { color: active ? theme.colors.accentText : theme.colors.inkPrimary }]}
                >
                  {entry.exercise.name}
                </Text>
              </Pressable>
              <Text numberOfLines={1} style={[styles.last, { color: theme.colors.inkSecondary }]}>
                {[
                  tag,
                  last
                    ? L().sport.running.last(
                        withLoadUnit(entry.exercise.settings?.loadUnit, () =>
                          formatWorkoutSet(last, entry.exercise.trackingType, sectionMode(entry.section)),
                        ),
                      )
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={L().sport.exerciseRow.optionsOf(entry.exercise.name)}
                style={styles.menu}
                hitSlop={6}
                onPress={() => onOpenMenu(entry)}
              >
                <Text style={[styles.more, { color: theme.colors.inkSecondary }]}>⋯</Text>
              </Pressable>
            </View>
            <View style={styles.pills}>
              {entry.sets.map((other, round) => {
                const done = other.completedAt !== null;
                const shown = other.id === set?.id;
                return (
                  <Pressable
                    key={other.id}
                    accessibilityRole="button"
                    accessibilityLabel={L().sport.running.pillLabel(entry.exercise.name, round + 1, done)}
                    accessibilityState={{ selected: shown }}
                    hitSlop={{ top: 6, bottom: 6 }}
                    style={[
                      styles.pill,
                      {
                        borderColor: shown && active ? theme.colors.accent : theme.colors.borderHairline,
                        backgroundColor: done ? theme.colors.surfaceOverlay : 'transparent',
                      },
                    ]}
                    onPress={() => onSelect(other)}
                  >
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.7}
                      style={[
                        styles.pillText,
                        {
                          color: done
                            ? theme.colors.successText
                            : shown
                              ? theme.colors.inkPrimary
                              : theme.colors.inkSecondary,
                        },
                      ]}
                    >
                      {done ? `✓ ${shortSet(other, entry)}` : L().sport.running.pillRound(round + 1)}
                    </Text>
                  </Pressable>
                );
              })}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${L().sport.exerciseRow.addSet}, ${entry.exercise.name}`}
                hitSlop={{ top: 6, bottom: 6 }}
                style={[styles.addPill, { borderColor: theme.colors.borderHairline }]}
                onPress={() => onAddSet(entry)}
              >
                <Icon name="plus" size={16} color={theme.colors.accentText} />
              </Pressable>
            </View>
            {/* Story 30.2: skill work's three values, named. */}
            {sectionMode(entry.section) === 'skill' ? (
              <View style={styles.titles} importantForAccessibility="no-hide-descendants">
                {SKILL_COLUMNS.map((key) => (
                  <Text
                    key={key}
                    style={[styles.columnTitle, { flex: FIELD_INPUT[key].flex, color: theme.colors.inkSecondary }]}
                  >
                    {fieldTexts(key, true).title}
                  </Text>
                ))}
                <View style={styles.checkSpace} />
              </View>
            ) : null}
            {set ? <View key={set.id}>{renderSet(entry, set, index, 'block')}</View> : null}
            {active ? (
              <>
                {clock}
                <CoachLine
                  key={entry.id}
                  exercise={entry.exercise}
                  onExplain={() => onExplainCoach(entry)}
                  onDismiss={() => onDismissCoach(entry)}
                />
              </>
            ) : null}
          </View>
        );
      })}
      <View style={styles.footer}>
        <Text style={[styles.restLine, { color: theme.colors.inkSecondary }]}>{restLine}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().sport.running.supersetOptions}
          style={styles.footerMenu}
          onPress={onSupersetMenu}
        >
          <Text style={[styles.more, { color: theme.colors.inkSecondary }]}>⋯</Text>
        </Pressable>
      </View>
    </View>
  );
}

const SKILL_COLUMNS = ['duration', 'hold', 'reps'] as const;

const styles = StyleSheet.create({
  titles: { flexDirection: 'row', gap: 6 },
  columnTitle: { fontSize: 11, fontWeight: '700', textAlign: 'center' },
  checkSpace: { width: 48 },
  panel: { gap: 10 },
  block: { borderWidth: 1, borderRadius: 14, padding: 8, gap: 6 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 4 },
  nameButton: { flex: 1, minHeight: 28, justifyContent: 'center' },
  name: { fontSize: 15, fontWeight: '700' },
  last: { flexShrink: 1, maxWidth: '55%', fontSize: 12, fontVariant: ['tabular-nums'] },
  menu: { width: 32, height: 28, alignItems: 'center', justifyContent: 'center' },
  more: { fontSize: 20 },
  pills: { flexDirection: 'row', gap: 4 },
  pill: {
    flex: 1,
    minWidth: 0,
    height: 32,
    borderWidth: 1,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addPill: { width: 36, height: 32, borderWidth: 1, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  pillText: { fontSize: 12, fontVariant: ['tabular-nums'] },
  footer: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 },
  restLine: { flex: 1, fontSize: 13 },
  footerMenu: { width: 44, height: 40, alignItems: 'center', justifyContent: 'center' },
});
