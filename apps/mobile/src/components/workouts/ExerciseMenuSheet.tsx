import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { KeyboardModal } from '../ui/Keyboard';
import { SetPlanPanel } from './SetPlanPanel';
import type { PlannedSet } from '../../lib/set-plans';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { sectionMode, type WorkoutExercise } from '@nexus/types';
import { RestChoice } from './RestChoice';
import { SET_FIELDS, SET_FIELD_LABELS, type SetField } from '../../lib/set-fields';
import type { ClockMode } from '../../lib/training-prefs';
import { formatDurationInput } from '../../lib/training-format';
import { useTheme } from '../../theme/useTheme';
import { MuscleMap } from './MuscleMap';
import { MUSCLE_LABELS, workedColors } from '../../lib/muscles';
import { L } from '../../i18n';

// ⋯ menu of an exercise in a session (DL-UX-16): rest duration (saved on the
// exercise for next time), remove the last set [ASSUMPTION — no swipe in
// this app], remove the exercise (confirmed). Mel, 2026-09-28: move it up or
// down. Mel, 2026-10-10: dragged into place instead (ReorderExercisesSheet).
// Mel, 2026-09-29: the fields its sets log beyond its type's (stays open too).
// Mel, 2026-10-17: every field, the type's own too, added or removed here.
// Mel, 2026-10-06: a timed exercise's button, compteur or minuteur; and
// supersets — joining the next exercise, leaving one, its own rest in it.
// Mel, 2026-11-11: shorter, and on the screen without scrolling — three
// shortcuts in a row, the rest (between sets; in a superset, its two: between
// its exercises and after each round), the settings folded behind a line
// that sums them up, the two removals side by side.
export function ExerciseMenuSheet({
  entry,
  showMuscles = false,
  canReorder,
  onReorder,
  onExplainCoach,
  onFilmSet,
  fields,
  onToggleField,
  onClose,
  onSetRest,
  clockMode,
  onClockMode,
  assist,
  onAssist,
  superset,
  onSupersetRest,
  onJoinNext,
  onLeaveSuperset,
  onRemoveLastSet,
  onRemoveExercise,
  onPlanSets,
  emomSec,
  onEmom,
  sections,
  onSection,
}: {
  entry: WorkoutExercise | null;
  // Story 30.1: the muscles it works, off the running screen.
  showMuscles?: boolean;
  // More than one exercise: their order can change.
  canReorder: boolean;
  onReorder: () => void;
  // Mel, 2026-10-23 — « expliquer au coach » (CoachNoteSheet).
  onExplainCoach: () => void;
  // Mel, 2026-10-24 — a set filmed and watched by the AI (FormCheckSheet).
  onFilmSet: () => void;
  // The fields its sets show (a touch adds or removes one; the screen asks
  // first when it holds values).
  fields: readonly SetField[];
  onToggleField: (field: SetField) => void;
  onClose: () => void;
  onSetRest: (seconds: number | null) => void;
  // null: the exercise has no timed button.
  clockMode: ClockMode | null;
  onClockMode: (mode: ClockMode) => void;
  // null: no signed load here; else whether a load typed is an assistance.
  assist: boolean | null;
  onAssist: (assist: boolean) => void;
  // inOne: in a superset; rests: its two; next: the next block's name.
  superset: { inOne: boolean; rests: { between: number; round: number | null } | null; next: string | null } | null;
  onSupersetRest: (kind: 'between' | 'round', seconds: number | null) => void;
  onJoinNext: () => void;
  onLeaveSuperset: () => void;
  onRemoveLastSet: () => void;
  onRemoveExercise: () => void;
  // Mel, 2026-12-03: a plan of sets (SetPlanPanel) — a ladder, a pyramid…
  onPlanSets: (sets: PlannedSet[], totalReps: number | null) => void;
  // Its EMOM interval in this session (null: none).
  emomSec: number | null;
  onEmom: (seconds: number | null) => void;
  // Story 30.2: the session's parts, the one it is in, and moving it (with its
  // superset).
  sections: { current: string; options: Array<{ id: string; name: string }> };
  onSection: (sectionId: string) => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  function confirmRemove(): void {
    if (!entry) {
      return;
    }
    Alert.alert(L().sport.exerciseMenu.removeTitle(entry.exercise.name), L().sport.exerciseMenu.removeBody, [
      { text: L().common.cancel, style: 'cancel' },
      { text: L().sport.exerciseMenu.remove, style: 'destructive', onPress: onRemoveExercise },
    ]);
  }

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [sectionsOpen, setSectionsOpen] = useState(false);
  useEffect(() => {
    if (entry === null) {
      setSettingsOpen(false);
      setPlanOpen(false);
      setSectionsOpen(false);
    }
  }, [entry]);
  const doneSets = entry?.sets.filter((set) => set.completedAt !== null).length ?? 0;
  const t = L().sport.exerciseMenu;
  const coachCount = entry?.exercise.coachNotes?.length ?? 0;
  // Skill work has its own fields, fixed.
  const skill = sectionMode(entry?.section) === 'skill';
  // What the folded settings hold, on one line.
  const summary = [
    fields.map((field) => SET_FIELD_LABELS[field]).join(', '),
    assist === null ? null : assist ? t.assistance : t.weight,
    clockMode === null ? null : clockMode === 'timer' ? t.timer : t.stopwatch,
  ]
    .filter((part): part is string => !!part)
    .join(' · ');

  const chip = (key: string, on: boolean, label: string, onPress: () => void, role: 'radio' | 'checkbox') => (
    <Pressable
      key={key}
      accessibilityRole={role}
      accessibilityState={role === 'radio' ? { selected: on } : { checked: on }}
      style={[
        styles.chip,
        { borderColor: on ? theme.colors.accent : theme.colors.borderHairline },
        on && { backgroundColor: theme.colors.accent },
      ]}
      onPress={onPress}
    >
      <Text style={[styles.chipText, { color: on ? theme.colors.accentForeground : theme.colors.inkPrimary }]}>
        {label}
      </Text>
    </Pressable>
  );

  const tile = (icon: string, label: string, onPress: () => void, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      style={[styles.tile, { borderColor: theme.colors.borderHairline }, disabled && styles.disabled]}
      onPress={onPress}
    >
      <Text style={styles.tileIcon}>{icon}</Text>
      <Text style={[styles.tileText, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );

  return (
    <KeyboardModal visible={entry !== null} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}
        accessibilityRole="button"
        accessibilityLabel={L().common.close}
        onPress={onClose}
      />
      <View
        accessibilityViewIsModal
        style={[
          styles.sheet,
          {
            backgroundColor: theme.colors.surfaceRaised,
            paddingBottom: insets.bottom + 12,
            borderColor: theme.colors.borderHairline,
          },
        ]}
      >
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
          {entry?.exercise.name}
        </Text>
        <ScrollView contentContainerStyle={styles.body}>
          {showMuscles && entry?.exercise.muscles && entry.exercise.muscles.primary.length > 0 ? (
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
          {/* Mel, 2026-11-11 — « plus clair, plus court, sans perdre d'informations ». */}
          <View style={styles.tiles}>
            {tile('⇅', t.orderShort, onReorder, !canReorder)}
            {tile('💬', coachCount ? `${t.coachShort} (${coachCount})` : t.coachShort, onExplainCoach)}
            {tile('🎥', t.filmShort, onFilmSet)}
            {tile('🪜', t.planShort, () => setPlanOpen((open) => !open))}
          </View>

          {planOpen ? (
            <SetPlanPanel doneSets={doneSets} onApply={onPlanSets} loadUnit={entry?.exercise.settings?.loadUnit} />
          ) : null}

          {superset?.inOne && superset.rests ? (
            <>
              <RestChoice
                label={t.betweenRest}
                current={superset.rests.between || null}
                onChoose={(seconds) => onSupersetRest('between', seconds)}
              />
              <RestChoice
                label={t.roundRest}
                current={superset.rests.round}
                onChoose={(seconds) => onSupersetRest('round', seconds)}
              />
            </>
          ) : (
            <>
              <RestChoice label={t.rest} current={entry?.exercise.restSeconds ?? null} onChoose={onSetRest} />
              {/* Mel, 2026-12-03 — EMOM: a set at the top of each interval. */}
              <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{t.emom}</Text>
              <View style={styles.chips}>
                {chip('emom-off', emomSec === null, t.emomOff, () => onEmom(null), 'radio')}
                {EMOM_CHOICES.map((seconds) =>
                  chip(
                    `emom-${seconds}`,
                    emomSec === seconds,
                    formatDurationInput(seconds),
                    () => onEmom(seconds),
                    'radio',
                  ),
                )}
              </View>
              {emomSec !== null ? (
                <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
                  {t.emomHint(formatDurationInput(emomSec))}
                </Text>
              ) : null}
            </>
          )}

          {superset?.next || superset?.inOne ? (
            <View style={styles.pair}>
              {superset.next ? (
                <Pressable
                  accessibilityRole="button"
                  style={[styles.pairButton, { borderColor: theme.colors.borderHairline }]}
                  onPress={onJoinNext}
                >
                  <Text style={[styles.pairText, { color: theme.colors.accentText }]} numberOfLines={2}>
                    🔗 {superset.inOne ? t.addToSuperset : t.supersetWith}
                    {superset.next}
                  </Text>
                </Pressable>
              ) : null}
              {superset.inOne ? (
                <Pressable
                  accessibilityRole="button"
                  style={[styles.pairButton, { borderColor: theme.colors.borderHairline }]}
                  onPress={onLeaveSuperset}
                >
                  <Text style={[styles.pairText, { color: theme.colors.inkPrimary }]} numberOfLines={2}>
                    {t.leaveSuperset}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: sectionsOpen }}
            style={[styles.fold, { borderColor: theme.colors.borderHairline }]}
            onPress={() => setSectionsOpen((open) => !open)}
          >
            <View style={styles.foldTexts}>
              <Text style={[styles.label, styles.flush, { color: theme.colors.inkSecondary }]}>{t.section}</Text>
              <Text style={[styles.foldSummary, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                {sections.options.find((option) => option.id === sections.current)?.name}
              </Text>
            </View>
            <Text style={[styles.foldArrow, { color: theme.colors.inkSecondary }]}>{sectionsOpen ? '▴' : '▾'}</Text>
          </Pressable>
          {sectionsOpen ? (
            <View style={styles.chips}>
              {sections.options.map((option) =>
                chip(option.id, option.id === sections.current, option.name, () => onSection(option.id), 'radio'),
              )}
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: settingsOpen }}
            style={[styles.fold, { borderColor: theme.colors.borderHairline }]}
            onPress={() => setSettingsOpen((open) => !open)}
          >
            <View style={styles.foldTexts}>
              <Text style={[styles.label, styles.flush, { color: theme.colors.inkSecondary }]}>{t.settings}</Text>
              <Text style={[styles.foldSummary, { color: theme.colors.inkPrimary }]} numberOfLines={2}>
                {summary}
              </Text>
            </View>
            <Text style={[styles.foldArrow, { color: theme.colors.inkSecondary }]}>{settingsOpen ? '▴' : '▾'}</Text>
          </Pressable>
          {settingsOpen ? (
            <>
              {skill ? null : <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{t.fields}</Text>}
              <View style={styles.chips}>
                {entry && !skill
                  ? SET_FIELDS.map((field) => {
                      const on = fields.includes(field);
                      return chip(
                        field,
                        on,
                        `${on ? '✓ ' : '+ '}${SET_FIELD_LABELS[field]}`,
                        () => onToggleField(field),
                        'checkbox',
                      );
                    })
                  : null}
              </View>
              {assist !== null ? (
                <>
                  <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{t.loadIs}</Text>
                  <View style={styles.chips}>
                    {chip('weight', !assist, t.weight, () => onAssist(false), 'radio')}
                    {chip('assist', assist, t.assistance, () => onAssist(true), 'radio')}
                  </View>
                </>
              ) : null}
              {clockMode ? (
                <>
                  <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{t.clock}</Text>
                  <View style={styles.chips}>
                    {chip('stopwatch', clockMode === 'stopwatch', t.stopwatch, () => onClockMode('stopwatch'), 'radio')}
                    {chip('timer', clockMode === 'timer', t.timer, () => onClockMode('timer'), 'radio')}
                  </View>
                  <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
                    {clockMode === 'timer' ? t.timerHint : t.stopwatchHint}
                  </Text>
                </>
              ) : null}
            </>
          ) : null}

          <View style={styles.pair}>
            <Pressable
              accessibilityRole="button"
              disabled={!entry || entry.sets.length === 0}
              style={[
                styles.pairButton,
                { borderColor: theme.colors.borderHairline },
                (!entry || entry.sets.length === 0) && styles.disabled,
              ]}
              onPress={onRemoveLastSet}
            >
              <Text style={[styles.pairText, { color: theme.colors.inkPrimary }]}>{t.removeLastSet}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              style={[styles.pairButton, { borderColor: theme.colors.borderHairline }]}
              onPress={confirmRemove}
            >
              <Text style={[styles.pairText, { color: theme.colors.danger }]}>{t.removeExercise}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </KeyboardModal>
  );
}

const EMOM_CHOICES = [30, 45, 60, 90, 120];

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 8,
    maxHeight: '90%',
  },
  body: { gap: 8 },
  muscles: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  musclesText: { flex: 1, fontSize: 12 },
  tiles: { flexDirection: 'row', gap: 8 },
  tile: {
    flex: 1,
    minHeight: 52,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 0,
    paddingHorizontal: 4,
  },
  tileIcon: { fontSize: 18 },
  tileText: { fontSize: 13, fontWeight: '600' },
  pair: { flexDirection: 'row', gap: 8 },
  pairButton: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  pairText: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  fold: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    gap: 8,
  },
  foldTexts: { flex: 1, gap: 2 },
  foldSummary: { fontSize: 14 },
  foldArrow: { fontSize: 18 },
  flush: { marginTop: 0 },
  title: {
    fontSize: 18,
    fontWeight: '600',
  },
  item: {
    minHeight: 48,
    justifyContent: 'center',
  },
  label: { fontSize: 12, fontWeight: '500', letterSpacing: 0.5, marginTop: 4 },
  hint: { fontSize: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  chipText: { fontSize: 15, fontWeight: '500' },
  itemText: {
    fontSize: 16,
    fontWeight: '500',
  },
  disabled: {
    opacity: 0.4,
  },
});
