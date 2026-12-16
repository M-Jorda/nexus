import { useCallback, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { type ExerciseCoach, type WorkoutExercise, type WorkoutSet, sectionMode } from '@nexus/types';
import type { SetValues } from '../../offline/training-repo';
import { MUSCLE_LABELS, workedColors } from '../../lib/muscles';
import { MuscleMap } from './MuscleMap';
import type { SetField } from '../../lib/set-fields';
import type { ClockMode, EntryPlan } from '../../lib/training-prefs';
import { SetClockBar } from './SetClockBar';
import { SetColumns, SetRow, type RegisterClock, type RegisterFlush, type SetClockHandle } from './SetRow';
import { formatDurationInput, formatWorkoutSet } from '../../lib/training-format';
import { withLoadUnit } from '../../lib/units';
import { useTheme } from '../../theme/useTheme';
import { Icon } from '../ui/Icon';
import { L } from '../../i18n';

// Mel, 2026-10-17 — after a long stall, the coach's kind said first.
const coachKindTag = (kind: ExerciseCoach['kind']): string =>
  kind === 'deload' ? L().sport.exerciseRow.deload : kind === 'swap' ? L().sport.exerciseRow.swap : '';

// EXPERIENCE.md Exercise row: collapsible header "Nom · n/N séries" (✓ once
// every set is checked) + ⋯ menu; several rows may be open at once
// (supersets). The progression button appears once a handler is given
// (the progression screen arrives with Story 12.6).
export function ExerciseRow({
  entry,
  previous,
  onDismissCoach,
  onExplainCoach,
  fields,
  clockMode = 'stopwatch',
  assist = false,
  plan,
  open,
  onToggleOpen,
  onOpenMenu,
  onOpenProgress,
  onAddSet,
  onSaveSet,
  onToggleSet,
  registerFlush,
  onFieldFocus,
  onPickVariant,
}: {
  entry: WorkoutExercise;
  previous: WorkoutSet[];
  // Mel sets the AI coach's proposal aside (training/coach-ai.ts).
  onDismissCoach?: () => void;
  // Mel, 2026-10-23: tells the coach what the numbers don't say (CoachNoteSheet).
  onExplainCoach?: () => void;
  // The fields its sets show, in order (lib/set-fields.ts).
  fields: readonly SetField[];
  clockMode?: ClockMode;
  // The ⋯ menu's choice: this exercise's load is an assistance.
  assist?: boolean;
  // Mel, 2026-12-03: its total aimed at and EMOM in this session.
  plan?: EntryPlan;
  open: boolean;
  onToggleOpen: () => void;
  onOpenMenu: () => void;
  onOpenProgress?: () => void;
  onAddSet: () => void;
  onSaveSet: (set: WorkoutSet, values: SetValues) => Promise<void>;
  onToggleSet: (set: WorkoutSet, completed: boolean) => Promise<void>;
  registerFlush: RegisterFlush;
  onFieldFocus?: () => void;
  // Mel, 2026-10-23: a set's variant picked (VariantSheet).
  onPickVariant?: (set: WorkoutSet) => void;
}) {
  const theme = useTheme();
  const done = entry.sets.filter((set) => set.completedAt !== null).length;
  const total = entry.sets.length;
  const allDone = total > 0 && done === total;
  const clocks = useRef(new Map<string, SetClockHandle>());
  const registerClock = useCallback<RegisterClock>((setId, handle) => {
    if (handle) clocks.current.set(setId, handle);
    else clocks.current.delete(setId);
  }, []);
  const type = entry.exercise.trackingType;
  const repsDone = entry.sets.reduce((sum, set) => sum + (set.completedAt !== null ? (set.reps ?? 0) : 0), 0);
  const aim = plan?.totalReps ?? null;
  const planTag = [
    aim !== null ? L().sport.exerciseRow.repsLeft(Math.max(0, aim - repsDone), aim) : null,
    plan?.emomSec ? `EMOM ${formatDurationInput(plan.emomSec)}` : null,
  ]
    .filter((part): part is string => part !== null)
    .join(' · ');
  const nextIndex = entry.sets.findIndex((set) => set.completedAt === null);
  // Mel, 2026-11-02: last time's sets, one line above the rows.
  const loadUnit = entry.exercise.settings?.loadUnit;
  const lastTime = withLoadUnit(loadUnit, () =>
    previous.map((set) => formatWorkoutSet(set, type, sectionMode(entry.section))).join('  ·  '),
  );

  return (
    <View
      style={[styles.card, { borderColor: theme.colors.borderHairline, backgroundColor: theme.colors.surfaceRaised }]}
    >
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={L().sport.exerciseRow.sets(entry.exercise.name, done, total, allDone)}
          style={styles.headerMain}
          onPress={onToggleOpen}
        >
          <Icon name={open ? 'chevronDown' : 'chevronRight'} size={16} />
          {allDone ? <Icon name="check" size={14} color={theme.colors.accentText} /> : null}
          <Text style={[styles.name, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
            {entry.exercise.name}
          </Text>
          <Text style={[styles.count, { color: theme.colors.inkSecondary }]}>
            {done}/{total} séries
            {planTag ? ` · ${planTag}` : ''}
          </Text>
        </Pressable>
        {onOpenProgress ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={L().sport.exerciseRow.progressOf(entry.exercise.name)}
            style={styles.iconButton}
            onPress={onOpenProgress}
          >
            <Icon name="chart" size={20} />
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().sport.exerciseRow.optionsOf(entry.exercise.name)}
          style={styles.iconButton}
          onPress={onOpenMenu}
        >
          <Text style={[styles.icon, { color: theme.colors.inkSecondary }]}>⋯</Text>
        </Pressable>
      </View>

      {/* Mel, 2026-11-02: an exercise folded is one line — its muscles and the
          coach's word come with its sets. */}
      {open ? (
        <>
          {/* Mel, 2026-10-06: the muscles it works, and the AI coach's proposal
              from the last session (none when there is no reason for one). */}
          {entry.exercise.muscles && entry.exercise.muscles.primary.length > 0 ? (
            <View style={styles.muscles}>
              <MuscleMap colors={workedColors(entry.exercise.muscles, theme.colors.accent)} width={20} labels={false} />
              <Text style={[styles.musclesText, { color: theme.colors.inkSecondary }]} numberOfLines={2}>
                {entry.exercise.muscles.primary.map((muscle) => MUSCLE_LABELS[muscle]).join(', ')}
                {entry.exercise.muscles.secondary.length > 0
                  ? ` · ${entry.exercise.muscles.secondary.map((muscle) => MUSCLE_LABELS[muscle]).join(', ')}`
                  : ''}
              </Text>
            </View>
          ) : null}
          {entry.exercise.coach && !entry.exercise.coach.dismissed ? (
            <View
              style={[styles.coach, { backgroundColor: theme.colors.surfaceOverlay, borderRadius: theme.rounded.md }]}
            >
              <Text
                accessibilityLabel={L().sport.exerciseRow.advice(entry.exercise.coach.text)}
                style={[
                  styles.coachText,
                  {
                    color: ['down', 'deload'].includes(entry.exercise.coach.kind)
                      ? theme.colors.warningText
                      : theme.colors.inkPrimary,
                  },
                ]}
              >
                <Text style={{ color: theme.colors.accentText, fontWeight: '700' }}>
                  Coach · {coachKindTag(entry.exercise.coach.kind)}
                </Text>
                {entry.exercise.coach.text}
              </Text>
              {entry.exercise.coach.reason ? (
                <Text style={[styles.coachReason, { color: theme.colors.inkSecondary }]}>
                  {entry.exercise.coach.reason}
                </Text>
              ) : null}
              <View style={styles.coachActions}>
                {onExplainCoach ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={L().sport.exerciseRow.explainLabel}
                    hitSlop={8}
                    onPress={onExplainCoach}
                  >
                    <Text style={[styles.coachDismiss, { color: theme.colors.accentText }]}>
                      {L().sport.exerciseRow.explain}
                    </Text>
                  </Pressable>
                ) : null}
                {onDismissCoach ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={L().sport.exerciseRow.ignoreLabel}
                    hitSlop={8}
                    onPress={onDismissCoach}
                  >
                    <Text style={[styles.coachDismiss, { color: theme.colors.inkSecondary }]}>
                      {L().sport.exerciseRow.ignore}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}
          <View style={styles.body}>
            {lastTime ? (
              <Text numberOfLines={1} style={[styles.lastTime, { color: theme.colors.inkSecondary }]}>
                {L().sport.labels.lastTime(lastTime)}
              </Text>
            ) : null}
            {fields.includes('duration') ? (
              <SetClockBar
                clockKey={entry.id}
                mode={clockMode}
                setIndex={nextIndex >= 0 ? nextIndex : null}
                setId={nextIndex >= 0 ? entry.sets[nextIndex]!.id : null}
                lastSeconds={nextIndex >= 0 ? (previous[nextIndex]?.durationSec ?? null) : null}
                clocks={clocks}
              />
            ) : null}
            <SetColumns
              fields={fields}
              signed={type === 'BODYWEIGHT_REPS' || type === 'DURATION'}
              assist={assist}
              loadUnit={loadUnit}
            />
            {entry.sets.map((set, index) => (
              <SetRow
                key={set.id}
                set={set}
                index={index}
                trackingType={entry.exercise.trackingType}
                fields={fields}
                assist={assist}
                loadUnit={loadUnit}
                previous={previous[index]}
                onSave={(values) => onSaveSet(set, values)}
                onToggle={(completed) => onToggleSet(set, completed)}
                registerFlush={registerFlush}
                registerClock={registerClock}
                onFieldFocus={onFieldFocus}
                onPickVariant={onPickVariant ? () => onPickVariant(set) : undefined}
              />
            ))}
            <Pressable accessibilityRole="button" style={styles.addSet} onPress={onAddSet}>
              <Text style={[styles.addSetText, { color: theme.colors.accentText }]}>
                {L().sport.exerciseRow.addSet}
              </Text>
            </Pressable>
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  muscles: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingBottom: 8 },
  musclesText: { flex: 1, fontSize: 12 },
  coach: { marginHorizontal: 12, marginBottom: 8, padding: 10, gap: 4 },
  coachText: { fontSize: 13, lineHeight: 18 },
  coachReason: { fontSize: 12 },
  coachActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 20 },
  coachDismiss: { fontSize: 12, fontWeight: '600' },
  card: {
    borderWidth: 1,
    borderRadius: 12,
    marginHorizontal: 12,
    marginBottom: 8,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 52,
    paddingLeft: 12,
  },
  name: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
  },
  count: {
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  iconButton: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    fontSize: 18,
  },
  body: {
    paddingHorizontal: 8,
    paddingBottom: 4,
  },
  lastTime: {
    fontSize: 12,
    paddingHorizontal: 4,
    paddingBottom: 6,
  },
  addSet: {
    minHeight: 48,
    justifyContent: 'center',
  },
  addSetText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
