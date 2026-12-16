import { Fragment, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  blockChange,
  entryBlocks,
  sectionIdOf,
  sectionMode,
  type WorkoutExercise,
  type WorkoutLog,
} from '@nexus/types';
import { L } from '../../../i18n';
import { workedColors } from '../../../lib/muscles';
import { formatWorkoutSet } from '../../../lib/training-format';
import { withLoadUnit } from '../../../lib/units';
import { useTheme } from '../../../theme/useTheme';
import { MuscleMap } from '../MuscleMap';
import { entrySummary } from './recap-format';
import { TrendMark, trendLabel } from './TrendMark';

const doneCount = (entry: WorkoutExercise) => entry.sets.filter((set) => set.completedAt !== null).length;

// One line per exercise or superset, unfolding to its sets; a warm-up or
// stretches fold into one line for the whole section.
export function RecapLines({
  workout,
  changes,
  sectionName,
  onOpenProgress,
  onSaveSuperset,
}: {
  // Its exercises already grouped by section (orderBySection).
  workout: WorkoutLog;
  changes: ReadonlyMap<string, number>;
  sectionName: (sectionId: string) => string;
  onOpenProgress: (exerciseId: string) => void;
  onSaveSuperset: (entries: WorkoutExercise[]) => void;
}) {
  const theme = useTheme();
  const t = L().sport.recap;
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (key: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const sections: Array<{ id: string; blocks: WorkoutExercise[][] }> = [];
  for (const block of entryBlocks(workout.exercises)) {
    const id = sectionIdOf(block[0]!);
    const last = sections.at(-1);
    if (last?.id === id) last.blocks.push(block);
    else sections.push({ id, blocks: [block] });
  }
  if (sections.length === 0) return null;
  const sectioned = sections.some((section) => section.id !== 'main');
  const secondary = { color: theme.colors.inkSecondary };
  const rule = { borderTopColor: theme.colors.borderHairline };

  function detail(entry: WorkoutExercise, named: boolean): ReactNode {
    const done = entry.sets.filter((set) => set.completedAt !== null);
    return (
      <View key={entry.id} style={styles.detail}>
        {named ? <Text style={[styles.member, { color: theme.colors.inkPrimary }]}>{entry.exercise.name}</Text> : null}
        {done.length === 0 ? (
          <Text style={[styles.meta, { color: theme.colors.inkDisabled }]}>{L().sport.session.noSetDone}</Text>
        ) : (
          done.map((set, index) => (
            <Text key={set.id} style={[styles.meta, secondary]}>
              {index + 1}.{' '}
              {withLoadUnit(entry.exercise.settings?.loadUnit, () =>
                formatWorkoutSet(set, entry.exercise.trackingType, sectionMode(entry.section)),
              )}
            </Text>
          ))
        )}
        {entry.note ? <Text style={[styles.meta, secondary]}>{entry.note}</Text> : null}
        {entry.exercise.muscles && entry.exercise.muscles.primary.length > 0 ? (
          <MuscleMap colors={workedColors(entry.exercise.muscles, theme.colors.accent)} width={20} labels={false} />
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().sport.session.progressOf(entry.exercise.name)}
          style={styles.link}
          onPress={() => onOpenProgress(entry.exercise.id)}
        >
          <Text style={[styles.linkText, { color: theme.colors.accentText }]}>{t.progress} ›</Text>
        </Pressable>
      </View>
    );
  }

  function saveSuperset(block: WorkoutExercise[]): ReactNode {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={L().sport.savedSupersets.saveLabel}
        style={styles.link}
        onPress={() => onSaveSuperset(block)}
      >
        <Text style={[styles.linkText, { color: theme.colors.accentText }]}>{L().sport.savedSupersets.saveLabel}</Text>
      </Pressable>
    );
  }

  function line(
    key: string,
    name: string,
    summary: string | null,
    change: number | null,
    body: () => ReactNode,
  ): ReactNode {
    const unfolded = open.has(key);
    return (
      <View key={key} style={[styles.item, rule]}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: unfolded }}
          accessibilityLabel={[name, summary, change === null ? null : trendLabel(change)].filter(Boolean).join(', ')}
          style={styles.line}
          onPress={() => toggle(key)}
        >
          <Text numberOfLines={2} style={[styles.name, { color: theme.colors.inkPrimary }]}>
            {name}
          </Text>
          <Text numberOfLines={1} style={[styles.summary, secondary]}>
            {summary ?? L().sport.session.noSetDone}
          </Text>
          {change === null ? null : <TrendMark change={change} form="arrow" />}
        </Pressable>
        {unfolded ? body() : null}
      </View>
    );
  }

  return (
    <View style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderRadius: theme.rounded.md }]}>
      {sections.map((section) => {
        const entries = section.blocks.flat();
        // Warm-up and stretches: one line, no arrow.
        if (sectionMode(section.id) === 'list') {
          const done = entries.filter((entry) => doneCount(entry) > 0).length;
          return line(section.id, sectionName(section.id), t.exercises(done, entries.length), null, () =>
            section.blocks.map((block) => (
              <Fragment key={block[0]!.supersetId ?? block[0]!.id}>
                {block.map((entry) => detail(entry, true))}
                {block.length > 1 ? saveSuperset(block) : null}
              </Fragment>
            )),
          );
        }
        return (
          <Fragment key={section.id}>
            {sectioned ? (
              <Text accessibilityRole="header" style={[styles.heading, rule, secondary]}>
                {sectionName(section.id).toUpperCase()}
              </Text>
            ) : null}
            {section.blocks.map((block) => {
              const first = block[0]!;
              if (block.length === 1) {
                return line(first.id, first.exercise.name, entrySummary(first), blockChange(block, changes), () =>
                  detail(first, false),
                );
              }
              const rounds = Math.max(...block.map(doneCount));
              return line(
                first.supersetId!,
                t.superset(rounds),
                rounds > 0 ? block.map((entry) => entry.exercise.name).join(', ') : null,
                blockChange(block, changes),
                () => (
                  <>
                    {block.map((entry) => detail(entry, true))}
                    {saveSuperset(block)}
                  </>
                ),
              );
            })}
          </Fragment>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 12, marginBottom: 10, paddingHorizontal: 12, paddingVertical: 4 },
  item: { borderTopWidth: StyleSheet.hairlineWidth },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  name: { flex: 1, fontSize: 14 },
  summary: { maxWidth: '50%', fontSize: 12, fontVariant: ['tabular-nums'] },
  heading: {
    borderTopWidth: StyleSheet.hairlineWidth,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    paddingTop: 12,
    paddingBottom: 4,
  },
  detail: { paddingBottom: 6, gap: 2 },
  member: { fontSize: 14, fontWeight: '600' },
  meta: { fontSize: 14, fontVariant: ['tabular-nums'] },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { fontSize: 14, fontWeight: '600' },
});
