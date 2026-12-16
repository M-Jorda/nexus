import type { ReactNode } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { isBlockDone, isBlockSkipped, sectionIdOf, type WorkoutExercise } from '@nexus/types';
import { TextField } from '../../ui/TextField';
import { supersetRounds } from '../SupersetBlock';
import { entrySummary } from './summaries';
import { useTheme } from '../../../theme/useTheme';
import { Icon } from '../../ui/Icon';
import { L } from '../../../i18n';

export interface PlanActions {
  name: string;
  nameError: string | null;
  onChangeName: (name: string) => void;
  onSaveName: () => void;
  onEditTimes: () => void;
  onAddExercise: () => void;
  onImportSuperset: () => void;
  onReorder: () => void;
  // Story 30.2: a section's options ('': all the sections).
  onSections: (sectionId: string) => void;
  // Story 30.3: the coach's warm-up, skill work and stretches.
  onProposals: () => void;
  sessionRests: string;
  onSessionRests: () => void;
  onDelete: () => void;
  // The coach's word on the last session of the same name.
  review: ReactNode;
}

const blockName = (block: WorkoutExercise[]): string =>
  block.length > 1
    ? L().sport.running.superset(block.map((entry) => entry.exercise.name).join(', '))
    : block[0]!.exercise.name;

const blockSummary = (block: WorkoutExercise[]): string =>
  block.length > 1 ? L().sport.running.rounds(supersetRounds(block).total) : entrySummary(block[0]!);

// The session as a whole: what is under way, what is coming and what is done,
// and everything that is not about the set being done. Drawn over the running
// screen, whose rows stay mounted (nothing typed is lost).
export function SessionPlan({
  blocks,
  current,
  elapsed,
  error,
  skipped,
  sectionName,
  onPick,
  onClose,
  onFinish,
  actions,
}: {
  blocks: WorkoutExercise[][];
  current: number;
  elapsed: string;
  error: string | null;
  skipped: readonly string[];
  sectionName: (sectionId: string) => string;
  onPick: (block: WorkoutExercise[]) => void;
  onClose: () => void;
  onFinish: () => void;
  actions: PlanActions;
}) {
  const theme = useTheme();
  const sets = blocks.flat().flatMap((entry) => entry.sets);
  const done = sets.filter((set) => set.completedAt !== null).length;
  const now = blocks[current];
  const others = blocks.map((block, index) => ({ block, index })).filter((item) => item.index !== current);
  const upcoming = others.filter((item) => !isBlockDone(item.block));
  const finished = others.filter((item) => isBlockDone(item.block));
  // Story 30.2: grouped by section once there is more than the main one (the
  // blocks come in section order).
  const sectioned = blocks.some((block) => sectionIdOf(block[0]!) !== 'main');
  const groups: Array<{ id: string; items: Array<{ block: WorkoutExercise[]; index: number }> }> = [];
  blocks.forEach((block, index) => {
    const id = sectionIdOf(block[0]!);
    const last = groups[groups.length - 1];
    if (last?.id === id) last.items.push({ block, index });
    else groups.push({ id, items: [{ block, index }] });
  });

  const heading = (text: string) => (
    <Text accessibilityRole="header" style={[styles.heading, { color: theme.colors.inkSecondary }]}>
      {text}
    </Text>
  );

  const row = ({ block, index }: { block: WorkoutExercise[]; index: number }, isDone: boolean) => (
    <Pressable
      key={block[0]!.id}
      accessibilityRole="button"
      style={[
        styles.row,
        { backgroundColor: theme.colors.surfaceRaised },
        isBlockSkipped(block, skipped) && !isDone && styles.skipped,
      ]}
      onPress={() => onPick(block)}
    >
      <View style={styles.rowIndex}>
        {isDone ? (
          <Icon name="check" size={14} color={theme.colors.successText} />
        ) : (
          <Text style={[styles.small, { color: theme.colors.inkSecondary }]}>{index + 1}</Text>
        )}
      </View>
      <Text
        numberOfLines={2}
        style={[styles.rowName, { color: isDone ? theme.colors.inkSecondary : theme.colors.inkPrimary }]}
      >
        {blockName(block)}
      </Text>
      <Text style={[styles.small, { color: theme.colors.inkSecondary }]}>{blockSummary(block)}</Text>
    </Pressable>
  );

  const nowCard = (block: WorkoutExercise[]) => (
    <Pressable
      accessibilityRole="button"
      style={[styles.now, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.accent }]}
      onPress={onClose}
    >
      <View style={styles.nowTitle}>
        <Text numberOfLines={2} style={[styles.nowName, { color: theme.colors.inkPrimary }]}>
          {blockName(block)}
        </Text>
        <Text style={[styles.small, { color: theme.colors.inkSecondary }]}>
          {block.flatMap((entry) => entry.sets).filter((set) => set.completedAt !== null).length}/
          {block.flatMap((entry) => entry.sets).length}
        </Text>
      </View>
      <View style={styles.bar}>
        {block
          .flatMap((entry) => entry.sets)
          .map((set) => (
            <View
              key={set.id}
              style={[
                styles.segment,
                {
                  backgroundColor: set.completedAt !== null ? theme.colors.success : theme.colors.borderHairline,
                },
              ]}
            />
          ))}
      </View>
    </Pressable>
  );

  const link = (label: string, onPress: () => void, color = theme.colors.accentText) => (
    <Pressable accessibilityRole="button" style={styles.link} onPress={onPress}>
      <Text style={[styles.linkText, { color }]}>{label}</Text>
    </Pressable>
  );

  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.surfaceBase }]}>
      <View style={styles.header}>
        <TextField
          accessibilityLabel={L().sport.session.name}
          value={actions.name}
          onChangeText={actions.onChangeName}
          onBlur={actions.onSaveName}
          returnKeyType="done"
          maxLength={100}
          style={[styles.name, { color: theme.colors.inkPrimary }]}
        />
        {link(L().sport.running.close, onClose)}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={L().sport.session.editTimes}
        style={styles.meta}
        onPress={actions.onEditTimes}
      >
        <Text style={[styles.small, { color: theme.colors.inkSecondary }]}>
          {elapsed} · {L().sport.running.count(done, sets.length)}
        </Text>
        <Icon name="edit" size={14} />
      </Pressable>
      {actions.nameError ? (
        <Text style={[styles.error, { color: theme.colors.danger }]}>{actions.nameError}</Text>
      ) : null}

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {sectioned ? (
          groups.map((group) => (
            <View key={group.id} style={styles.group}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={L().sport.sections.options(sectionName(group.id))}
                style={styles.sectionHeader}
                onPress={() => actions.onSections(group.id)}
              >
                <Text style={[styles.heading, styles.sectionName, { color: theme.colors.inkSecondary }]}>
                  {sectionName(group.id).toUpperCase()}
                  {skipped.includes(group.id) ? ` · ${L().sport.sections.skippedMark}` : ''}
                </Text>
                <Text style={[styles.more, { color: theme.colors.inkSecondary }]}>⋯</Text>
              </Pressable>
              {group.items.map((item) =>
                item.index === current ? (
                  <View key={item.block[0]!.id}>{nowCard(item.block)}</View>
                ) : (
                  row(item, isBlockDone(item.block))
                ),
              )}
            </View>
          ))
        ) : (
          <>
            {now ? (
              <>
                {heading(L().sport.running.now)}
                {nowCard(now)}
              </>
            ) : null}
            {upcoming.length > 0 ? heading(L().sport.running.upcoming) : null}
            {upcoming.map((item) => row(item, false))}
            {finished.length > 0 ? heading(L().sport.running.done) : null}
            {finished.map((item) => row(item, true))}
          </>
        )}

        {error ? <Text style={[styles.error, { color: theme.colors.danger }]}>{error}</Text> : null}

        <Pressable
          accessibilityRole="button"
          style={[styles.add, { borderColor: theme.colors.borderHairline }]}
          onPress={() =>
            Alert.alert(L().sport.running.add, undefined, [
              { text: L().common.cancel, style: 'cancel' },
              { text: L().sport.running.addSaved, onPress: actions.onImportSuperset },
              { text: L().sport.running.addExercise, onPress: actions.onAddExercise },
            ])
          }
        >
          <Text style={[styles.linkText, { color: theme.colors.accentText }]}>{L().sport.running.add}</Text>
        </Pressable>
        {blocks.flat().length > 1 ? link(L().sport.running.reorder, actions.onReorder) : null}
        {link(L().sport.sections.open, () => actions.onSections(''))}
        {link(L().sport.proposals.open, actions.onProposals)}
        {link(actions.sessionRests, actions.onSessionRests, theme.colors.inkSecondary)}
        {actions.review}
        {link(L().sport.session.delete, actions.onDelete, theme.colors.danger)}
      </ScrollView>
      {link(L().sport.running.finish, onFinish, theme.colors.inkSecondary)}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 4, gap: 8 },
  name: { flex: 1, fontSize: 20, fontWeight: '700', paddingVertical: 4 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 16 },
  small: { fontSize: 13, fontVariant: ['tabular-nums'] },
  content: { paddingHorizontal: 12, paddingBottom: 12, gap: 8 },
  heading: { fontSize: 12, fontWeight: '700', letterSpacing: 1, paddingHorizontal: 4, paddingTop: 6 },
  now: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
  nowTitle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nowName: { flex: 1, fontSize: 16 },
  bar: { flexDirection: 'row', gap: 4 },
  segment: { flex: 1, height: 10, borderRadius: 5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, borderRadius: 10, paddingHorizontal: 12 },
  rowIndex: { width: 16, alignItems: 'center' },
  rowName: { flex: 1, fontSize: 14 },
  group: { gap: 8 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 36 },
  sectionName: { flex: 1, paddingTop: 0 },
  more: { fontSize: 20, paddingHorizontal: 8 },
  skipped: { opacity: 0.45 },
  add: { minHeight: 48, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  link: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  linkText: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  error: { fontSize: 13, paddingHorizontal: 16 },
});
