import type { Ref } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ExerciseLoadUnit, WorkoutSet } from '@nexus/types';
import { TextField } from '../../ui/TextField';
import type { SetValues } from '../../../offline/training-repo';
import {
  formatDecimalInput,
  formatDurationInput,
  parseDecimal,
  parseDurationInput,
} from '../../../lib/training-format';
import type { SetField } from '../../../lib/set-fields';
import {
  FIELD_INPUT,
  fieldTexts,
  textsOf,
  useSetDraft,
  type NumberField,
  type RegisterClock,
  type RegisterFlush,
  type Texts,
} from '../SetRow';
import { useTheme } from '../../../theme/useTheme';
import { Icon } from '../../ui/Icon';
import { L } from '../../../i18n';

// The columns' order here: the load before the reps.
const ORDER: readonly NumberField[] = ['load', 'reps', 'duration', 'km', 'elevation'];
// Story 30.2: skill work — practice time first.
const SKILL_ORDER: readonly NumberField[] = ['duration', 'hold', 'reps'];
const STEP: Record<NumberField, number> = { load: 1, reps: 1, duration: 5, km: 0.1, elevation: 1, hold: 1 };
const NO_HINT: Texts = { reps: '', load: '', duration: '', km: '', elevation: '', hold: '' };

export const numberFields = (fields: readonly SetField[]): NumberField[] =>
  (fields.includes('hold') ? SKILL_ORDER : ORDER).filter((key) => fields.includes(key));

// The set number's column: wider with a variant's label under it.
export const indexColumn = (fields: readonly SetField[]) => (fields.includes('variant') ? 44 : 22);

// One step up or down from the value shown (else last time's), never below 0.
function stepped(key: NumberField, text: string, hint: string, direction: 1 | -1): string {
  const time = key === 'duration' || key === 'hold';
  const read = time ? parseDurationInput : parseDecimal;
  const typed = text === '' ? undefined : read(text);
  // An empty field starts from last time's value.
  const base = typed ?? (hint === '' ? 0 : (read(hint) ?? 0));
  const next = Math.max(0, Math.round((base + direction * STEP[key]) * 100) / 100);
  return time ? formatDurationInput(next) : formatDecimalInput(next);
}

// A set on the running screen. Always mounted while shown, so what was typed
// is kept and flushed; `active` gives it the fields and − / +, else it is plain
// text and a touch selects it.
export function RunningSet({
  set,
  index,
  exerciseName,
  fields,
  assist,
  previous,
  layout,
  active,
  done,
  rowRef,
  onSelect,
  onCheck,
  onUncheck,
  onSave,
  onPickVariant,
  onFieldFocus,
  registerFlush,
  registerClock,
  loadUnit,
}: {
  // Story 32.1: the exercise's own load unit (absent: the app's).
  loadUnit?: ExerciseLoadUnit | null;
  set: WorkoutSet;
  index: number;
  exerciseName: string;
  fields: readonly SetField[];
  assist: boolean;
  previous: WorkoutSet | undefined;
  // 'table': a row of one exercise's table; 'block': a superset's values.
  layout: 'table' | 'block';
  active: boolean;
  // As shown: checked on the tap, before the store catches up.
  done: boolean;
  rowRef?: Ref<View>;
  onSelect: () => void;
  // `ready` stores what is typed; false: a value is impossible.
  onCheck: (ready: Promise<boolean>) => void;
  onUncheck: () => void;
  onSave: (values: SetValues) => Promise<void>;
  onPickVariant: () => void;
  onFieldFocus: () => void;
  registerFlush: RegisterFlush;
  registerClock: RegisterClock;
}) {
  const theme = useTheme();
  const { texts, negativeLoad, error, textsRef, negativeRef, edit, commit } = useSetDraft({
    set,
    fields,
    assist,
    onSave,
    registerFlush,
    registerClock,
    loadUnit,
  });
  const hint = previous ? textsOf(previous, loadUnit) : NO_HINT;
  const keys = numberFields(fields);
  // More than two fields (distance, elevation…): typed, no − / +.
  const steppers = active && keys.length <= 2;
  const hasVariant = fields.includes('variant');
  const skill = fields.includes('hold');
  // A hold or attempts not noted stay not noted: only the practice time is
  // taken from last time.
  const optional = (key: NumberField) => skill && key !== 'duration';

  function press(): void {
    if (done) {
      onUncheck();
      return;
    }
    // What is shown is what is logged: an empty field takes last time's value.
    const next = { ...textsRef.current };
    let sign = negativeRef.current;
    let filled = false;
    for (const key of keys) {
      if (next[key] !== '' || hint[key] === '' || optional(key)) continue;
      next[key] = hint[key];
      filled = true;
      if (key === 'load' && previous?.weightKg != null) sign = previous.weightKg < 0;
    }
    if (filled) edit(next, sign);
    onCheck(commit());
  }

  const change = (key: NumberField, value: string) => edit({ ...textsRef.current, [key]: value });
  const step = (key: NumberField, direction: 1 | -1) => {
    change(key, stepped(key, textsRef.current[key], hint[key], direction));
    void commit();
  };

  function label(key: NumberField): string {
    if (key === 'load' && negativeLoad) return L().sport.setRow.assistLabel;
    return fieldTexts(key, skill, loadUnit).label;
  }

  function value(key: NumberField) {
    const shown = texts[key] || (done && optional(key) ? '' : hint[key]) || '–';
    const muted = !done && (!active || texts[key] === '');
    if (!active) {
      return (
        <Pressable
          key={key}
          accessibilityRole="button"
          accessibilityLabel={`${L().sport.running.selectSet(index + 1, done)} : ${label(key)} ${shown}`}
          style={[styles.column, { flex: FIELD_INPUT[key].flex }]}
          onPress={onSelect}
        >
          <Text
            numberOfLines={1}
            style={[styles.plain, { color: muted ? theme.colors.inkSecondary : theme.colors.inkPrimary }]}
          >
            {shown}
          </Text>
        </Pressable>
      );
    }
    const button = (direction: 1 | -1) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={(direction > 0 ? L().sport.running.more : L().sport.running.less)(label(key))}
        style={[styles.step, { backgroundColor: theme.colors.surfaceOverlay }]}
        onPress={() => step(key, direction)}
      >
        <Icon name={direction > 0 ? 'plus' : 'minus'} size={20} color={theme.colors.inkPrimary} />
      </Pressable>
    );
    return (
      <View key={key} style={[styles.column, styles.stepper, { flex: FIELD_INPUT[key].flex }]}>
        {steppers ? button(-1) : null}
        <TextField
          accessibilityLabel={L().sport.setRow.fieldOfSet(label(key), index + 1)}
          value={texts[key]}
          placeholder={hint[key] || '–'}
          placeholderTextColor={theme.colors.inkDisabled}
          keyboardType={FIELD_INPUT[key].keyboard}
          returnKeyType="done"
          selectTextOnFocus
          onFocus={onFieldFocus}
          onChangeText={(text) => change(key, text)}
          onBlur={() => void commit()}
          style={[
            styles.input,
            { color: theme.colors.inkPrimary },
            !steppers && { borderWidth: 1, borderColor: theme.colors.borderHairline },
          ]}
        />
        {steppers ? button(1) : null}
      </View>
    );
  }

  const variant = hasVariant ? (
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.7}
      style={[styles.variant, { color: set.variant ? theme.colors.accentText : theme.colors.inkDisabled }]}
    >
      {set.variant ?? L().sport.setRow.normal}
    </Text>
  ) : null;

  return (
    <View ref={rowRef} collapsable={false}>
      <View style={[styles.row, active && styles.activeRow]}>
        {layout === 'table' || hasVariant ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              hasVariant
                ? L().sport.setRow.variantOf(index + 1, set.variant ?? null)
                : L().sport.running.selectSet(index + 1, done)
            }
            style={[styles.index, { width: indexColumn(fields) }]}
            onPress={hasVariant ? onPickVariant : onSelect}
          >
            {layout === 'table' ? (
              <Text style={[styles.indexText, { color: theme.colors.inkSecondary }]}>{index + 1}</Text>
            ) : null}
            {variant}
          </Pressable>
        ) : null}
        {keys.map(value)}
        <View style={styles.checkColumn}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: done }}
            accessibilityLabel={L().sport.running.check(exerciseName, index + 1, done)}
            hitSlop={6}
            style={[
              styles.check,
              active && styles.activeCheck,
              { borderColor: done || active ? theme.colors.accent : theme.colors.borderHairline },
              done && { backgroundColor: theme.colors.accent },
            ]}
            onPress={press}
          >
            {done || active ? (
              <Icon
                name="check"
                size={active ? 24 : 20}
                strokeWidth={3}
                color={done ? theme.colors.accentForeground : theme.colors.accentText}
              />
            ) : null}
          </Pressable>
        </View>
      </View>
      {error ? (
        <Text accessibilityLiveRegion="polite" style={[styles.error, { color: theme.colors.danger }]}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  activeRow: { minHeight: 56 },
  index: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  indexText: { fontSize: 14, fontWeight: '600' },
  variant: { fontSize: 9, fontWeight: '600' },
  column: { minWidth: 0, minHeight: 44, justifyContent: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  plain: { textAlign: 'center', fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  step: { width: 38, height: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  input: {
    flex: 1,
    minWidth: 0,
    height: 48,
    borderRadius: 10,
    padding: 0,
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  checkColumn: { width: 48, alignItems: 'center' },
  check: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  activeCheck: { width: 48, height: 48, borderRadius: 24 },
  error: { fontSize: 12, textAlign: 'center' },
});
