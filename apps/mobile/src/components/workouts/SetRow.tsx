import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import { loadInUnit, loadToKg, type ExerciseLoadUnit, type ExerciseTrackingType, type WorkoutSet } from '@nexus/types';
import type { SetValues } from '../../offline/training-repo';
import {
  formatDecimalInput,
  formatDurationInput,
  parseDecimal,
  formatWorkoutSet,
  parseDurationInput,
} from '../../lib/training-format';
import type { SetField } from '../../lib/set-fields';
import { trainingErrorMessage } from './trainingErrors';
import { useTheme } from '../../theme/useTheme';
import { Icon } from '../ui/Icon';
import { L } from '../../i18n';
import { fromUnit, toLoad, weightUnit, withLoadUnit } from '../../lib/units';

export interface Texts {
  reps: string;
  load: string;
  duration: string;
  km: string;
  elevation: string;
  hold: string;
}

export function textsOf(set: WorkoutSet, loadUnit?: ExerciseLoadUnit | null): Texts {
  return {
    reps: set.reps === null ? '' : String(set.reps),
    load:
      set.weightKg === null ? '' : withLoadUnit(loadUnit, () => formatDecimalInput(toLoad(Math.abs(set.weightKg!)))),
    duration: formatDurationInput(set.durationSec),
    km: set.distanceM === null ? '' : formatDecimalInput(set.distanceM / 1000),
    elevation: set.elevationM === null ? '' : formatDecimalInput(set.elevationM),
    hold: formatDurationInput(set.holdSec ?? null),
  };
}

type Parsed = { values: SetValues } | { error: string };
// The fields typed as numbers (the variant is picked, not typed).
export type NumberField = Exclude<SetField, 'variant'>;

// Only the fields this row shows (lib/set-fields.ts shownSetFields);
// unreadable text → error. A signed load (assistance) keeps its sign.
function parseTexts(
  texts: Texts,
  negativeLoad: boolean,
  fields: readonly SetField[],
  loadUnit?: ExerciseLoadUnit | null,
): Parsed {
  return withLoadUnit(loadUnit, () => parseTextsInUnit(texts, negativeLoad, fields));
}

function parseTextsInUnit(texts: Texts, negativeLoad: boolean, fields: readonly SetField[]): Parsed {
  const values: SetValues = {};
  const fail = { error: L().sport.setRow.invalid };
  for (const field of fields) {
    if (field === 'variant') continue;
    if (field === 'duration' || field === 'hold') {
      const duration = parseDurationInput(texts[field]);
      if (duration === undefined) {
        return fail;
      }
      // A hold of 0 is no hold.
      if (field === 'hold') values.holdSec = duration || null;
      else values.durationSec = duration;
      continue;
    }
    const number = parseDecimal(texts[field]);
    if (number === undefined || (field === 'reps' && number !== null && !Number.isInteger(number))) {
      return fail;
    }
    if (field === 'reps') values.reps = number;
    // Typed in the unit shown, kept in kg.
    else if (field === 'load') values.weightKg = number === null ? null : fromUnit(negativeLoad ? -number : number);
    else if (field === 'km') values.distanceM = number === null ? null : Math.round(number * 1000 * 100) / 100;
    else values.elevationM = number;
  }
  return { values };
}

// Mel, 2026-11-02 — « je veux que tout s'écrive sur une ligne »: each field a
// column sharing the row's width, its unit in the column's title.
export const FIELD_INPUT: Record<NumberField, { keyboard: 'number-pad' | 'decimal-pad'; flex: number }> = {
  reps: { keyboard: 'number-pad', flex: 1 },
  load: { keyboard: 'decimal-pad', flex: 1.2 },
  duration: { keyboard: 'number-pad', flex: 1.2 },
  km: { keyboard: 'decimal-pad', flex: 1.1 },
  elevation: { keyboard: 'decimal-pad', flex: 1 },
  hold: { keyboard: 'number-pad', flex: 1.2 },
};

// The number column's width beside the fields: wider with a variant's label.
const indexWidth = (fields: readonly SetField[]) => (fields.includes('variant') ? 44 : 22);

// A column's title and label; the load in the unit shown (lib/units.ts), and
// skill work's own (practice time, attempts).
export const fieldTexts = (key: NumberField, skill = false, loadUnit?: ExerciseLoadUnit | null) => {
  if (skill && (key === 'duration' || key === 'reps')) return L().sport.setRow.skill[key];
  const lb = withLoadUnit(loadUnit, () => weightUnit() === 'lb');
  return key === 'load' && lb ? L().sport.setRow.fields.loadLb : L().sport.setRow.fields[key];
};

// Only the keys this tracking type writes are compared.
function differs(values: SetValues, baseline: SetValues): boolean {
  return (Object.keys(values) as Array<keyof SetValues>).some(
    (key) => (values[key] ?? null) !== (baseline[key] ?? null),
  );
}

function isNegative(set: WorkoutSet): boolean {
  return set.weightKg !== null && set.weightKg < 0;
}

export type RegisterFlush = (setId: string, flush: (() => Promise<boolean>) | null) => void;

// What the exercise's one chrono (SetClockBar) reads from and writes to a set.
export interface SetClockHandle {
  typedSeconds: () => number | null | undefined;
  write: (seconds: number) => void;
}
export type RegisterClock = (setId: string, handle: SetClockHandle | null) => void;

// The columns' titles, once above the exercise's sets. Signed: a load is a
// ballast (LEST) or, by the ⋯ menu's choice, an assistance (ASSIST.).
export function SetColumns({
  fields,
  signed,
  assist,
  loadUnit,
}: {
  fields: readonly SetField[];
  signed: boolean;
  assist: boolean;
  loadUnit?: ExerciseLoadUnit | null;
}) {
  const theme = useTheme();
  return (
    <View style={styles.row} importantForAccessibility="no-hide-descendants">
      <Text style={[styles.columnTitle, { width: indexWidth(fields), color: theme.colors.inkDisabled }]}>#</Text>
      <View style={styles.fields}>
        {fields.map((key) =>
          key === 'variant' ? null : (
            <Text
              key={key}
              numberOfLines={1}
              style={[styles.columnTitle, { flex: FIELD_INPUT[key].flex, color: theme.colors.inkDisabled }]}
            >
              {key === 'load' && signed
                ? assist
                  ? L().sport.setRow.assistTitle
                  : L().sport.setRow.weightTitle
                : fieldTexts(key, fields.includes('hold'), loadUnit).title}
            </Text>
          ),
        )}
      </View>
      <View style={styles.checkSpace} />
    </View>
  );
}

// The typed values of one set, shared by this row and the running screen's
// (running/RunningSet.tsx). Edits commit on blur, before a check/uncheck, when
// the screen flushes (+ Série, Terminer) and when the row unmounts.
export function useSetDraft({
  set,
  fields,
  assist,
  onSave,
  registerFlush,
  registerClock,
  loadUnit,
}: {
  set: WorkoutSet;
  fields: readonly SetField[];
  assist: boolean;
  loadUnit?: ExerciseLoadUnit | null;
  onSave: (values: SetValues) => Promise<void>;
  registerFlush: RegisterFlush;
  registerClock: RegisterClock;
}) {
  const [texts, setTexts] = useState<Texts>(() => textsOf(set, loadUnit));
  const signFor = (candidate: WorkoutSet) => (candidate.weightKg === null ? assist : isNegative(candidate));
  const [negativeLoad, setNegativeLoad] = useState(() => signFor(set));
  const [error, setError] = useState<string | null>(null);
  const textsRef = useRef(texts);
  const negativeRef = useRef(negativeLoad);
  // What is stored, as displayed: comparing against it (not the raw value)
  // means a synced 5123 m shown as "5,12" is never rewritten by a blur.
  const saved = useRef({ texts: textsOf(set, loadUnit), negative: signFor(set) });
  // Typed but not stored yet (or refused): a refetch must not overwrite it.
  const dirty = useRef(false);
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));
  const commitRef = useRef<() => Promise<boolean>>(() => Promise.resolve(true));
  function edit(nextTexts: Texts, nextNegative: boolean = negativeRef.current): void {
    textsRef.current = nextTexts;
    negativeRef.current = nextNegative;
    dirty.current = true;
    setTexts(nextTexts);
    setNegativeLoad(nextNegative);
  }

  // Follow the stored set (sync, "+ Série", undo) unless something typed is
  // still pending. An empty load takes the ⋯ menu's sign.
  const shownUnit = useRef(withLoadUnit(loadUnit, weightUnit));
  useEffect(() => {
    // The unit changed under a typed load: say the same weight in the new unit.
    const now = withLoadUnit(loadUnit, weightUnit);
    if (now !== shownUnit.current) {
      const typed = parseDecimal(textsRef.current.load);
      if (dirty.current && typed) {
        const converted = formatDecimalInput(loadInUnit(loadToKg(typed, shownUnit.current), now));
        textsRef.current = { ...textsRef.current, load: converted };
        setTexts(textsRef.current);
      }
      shownUnit.current = now;
    }
    const fresh = textsOf(set, loadUnit);
    const sign = set.weightKg === null ? assist : isNegative(set);
    saved.current = { texts: fresh, negative: sign };
    if (!dirty.current) {
      textsRef.current = fresh;
      setTexts(fresh);
      negativeRef.current = sign;
      setNegativeLoad(sign);
    }
  }, [set, assist, loadUnit]);

  // One commit at a time, each against what the previous one stored.
  function commit(nextTexts: Texts = textsRef.current, nextNegative: boolean = negativeRef.current): Promise<boolean> {
    const run = queue.current.then(async () => {
      const parsed = parseTexts(nextTexts, nextNegative, fields, loadUnit);
      if ('error' in parsed) {
        setError(parsed.error);
        return false;
      }
      const baseline = parseTexts(saved.current.texts, saved.current.negative, fields, loadUnit);
      const unchanged = textsRef.current === nextTexts && negativeRef.current === nextNegative;
      if ('values' in baseline && !differs(parsed.values, baseline.values)) {
        if (unchanged) {
          dirty.current = false;
        }
        setError(null);
        return true;
      }
      try {
        await onSave(parsed.values);
        saved.current = { texts: nextTexts, negative: nextNegative };
        if (unchanged) {
          dirty.current = false;
        }
        setError(null);
        return true;
      } catch (err) {
        setError(trainingErrorMessage(err));
        return false;
      }
    });
    queue.current = run.catch(() => false);
    return run;
  }

  useEffect(() => {
    commitRef.current = () => commit();
  });

  useEffect(() => {
    registerFlush(set.id, () => (dirty.current ? commitRef.current() : Promise.resolve(true)));
    return () => registerFlush(set.id, null);
  }, [set.id, registerFlush]);

  useEffect(() => {
    registerClock(set.id, {
      typedSeconds: () => parseDurationInput(textsRef.current.duration),
      write: (seconds) => {
        const next = { ...textsRef.current, duration: formatDurationInput(seconds) };
        edit(next);
        void commitRef.current();
      },
    });
    return () => registerClock(set.id, null);
    // edit and the refs it uses never change meaning between renders.
  }, [set.id, registerClock]);

  // Collapsing the exercise or leaving the screen unmounts the row without
  // a blur: store what was typed.
  useEffect(
    () => () => {
      if (dirty.current) {
        void commitRef.current();
      }
    },
    [],
  );

  return { texts, negativeLoad, error, setError, textsRef, negativeRef, dirty, edit, commit };
}

// EXPERIENCE.md Set row: index, value fields per tracking type and the check
// circle (Habit-row interaction), on one line; last time's value in the empty
// fields. A checked set folds to its summary, a tap unfolds it (Mel,
// 2026-11-02). Edits commit on blur, before a check/uncheck, when the screen
// flushes (+ Série, Terminer) and when the row unmounts (collapse, back).
// Errors stay inline.
export function SetRow({
  set,
  index,
  trackingType,
  fields,
  assist = false,
  previous,
  onSave,
  onToggle,
  registerFlush,
  registerClock,
  onFieldFocus,
  onPickVariant,
  loadUnit,
}: {
  set: WorkoutSet;
  index: number;
  // Story 32.1: the exercise's own load unit (absent: the app's).
  loadUnit?: ExerciseLoadUnit | null;
  trackingType: ExerciseTrackingType;
  // The fields shown, in order (lib/set-fields.ts shownSetFields).
  fields: readonly SetField[];
  // The ⋯ menu's choice: a load typed on an empty set is an assistance.
  assist?: boolean;
  previous: WorkoutSet | undefined;
  onSave: (values: SetValues) => Promise<void>;
  onToggle: (completed: boolean) => Promise<void>;
  registerFlush: RegisterFlush;
  registerClock: RegisterClock;
  // Lets the screen bring this field above an already-open keyboard.
  onFieldFocus?: () => void;
  // Mel, 2026-10-23: opens the variant picker (VariantSheet) for this set.
  onPickVariant?: () => void;
}) {
  const theme = useTheme();
  const { texts, negativeLoad, error, setError, dirty, edit, commit, textsRef } = useSetDraft({
    set,
    fields,
    assist,
    onSave,
    registerFlush,
    registerClock,
    loadUnit,
  });
  const [unfolded, setUnfolded] = useState(false);
  const busy = useRef(false);
  // Mel, 2026-10-06 — the check shows on the tap; the stored set catches up.
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const stored = set.completedAt !== null;
  const completed = optimistic ?? stored;
  useEffect(() => {
    if (optimistic === stored) setOptimistic(null);
  }, [optimistic, stored]);

  async function toggle(): Promise<void> {
    if (busy.current) {
      return;
    }
    busy.current = true;
    const next = !completed;
    setOptimistic(next);
    setUnfolded(false);
    try {
      if (!(await commit())) {
        setOptimistic(null);
        return;
      }
      await onToggle(next);
      setError(null);
    } catch (err) {
      setOptimistic(null);
      setError(trainingErrorMessage(err));
    } finally {
      busy.current = false;
    }
  }

  // What an empty field shows: last time's value.
  const hint: Record<keyof Texts, string> = previous
    ? textsOf(previous, loadUnit)
    : { reps: '', load: '', duration: '', km: '', elevation: '', hold: '' };

  function field(key: NumberField) {
    const input = FIELD_INPUT[key];
    const signedLoad = key === 'load' && signed;
    const label = signedLoad
      ? negativeLoad
        ? L().sport.setRow.assistLabel
        : L().sport.setRow.weightLabel
      : fieldTexts(key, fields.includes('hold'), loadUnit).label;
    return (
      <TextField
        key={key}
        accessibilityLabel={L().sport.setRow.fieldOfSet(label, index + 1)}
        value={texts[key]}
        placeholder={hint[key] || '–'}
        placeholderTextColor={theme.colors.inkDisabled}
        keyboardType={input.keyboard}
        returnKeyType="done"
        selectTextOnFocus
        onFocus={onFieldFocus}
        onChangeText={(value) => edit({ ...textsRef.current, [key]: value })}
        onBlur={() => {
          if (dirty.current) {
            void commit();
          }
        }}
        style={[
          styles.input,
          { flex: input.flex, color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline },
          !completed && styles.muted,
        ]}
      />
    );
  }

  // Assistance (a negative load) only on bodyweight and hold exercises.
  const signed = trackingType === 'BODYWEIGHT_REPS' || trackingType === 'DURATION';
  const hasVariant = fields.includes('variant');
  // Skill work is the only one logging a hold.
  const summary = withLoadUnit(loadUnit, () =>
    formatWorkoutSet(set, trackingType, fields.includes('hold') ? 'skill' : 'standard'),
  );

  if (completed && !unfolded && error === null) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={L().sport.setRow.doneSet(index + 1, summary)}
        style={styles.folded}
        onPress={() => setUnfolded(true)}
      >
        <Text style={[styles.foldedIndex, { color: theme.colors.inkSecondary }]}>{index + 1}</Text>
        <Icon name="check" size={14} strokeWidth={3} color={theme.colors.accentText} />
        <Text numberOfLines={1} style={[styles.foldedText, { color: theme.colors.inkSecondary }]}>
          {summary}
        </Text>
        <Icon name="chevronDown" size={14} color={theme.colors.inkDisabled} />
      </Pressable>
    );
  }

  return (
    <View style={styles.wrapper}>
      <View style={styles.row}>
        {/* Mel, 2026-11-02: the variant, a small label under the set's number. */}
        <Pressable
          accessibilityRole={hasVariant ? 'button' : undefined}
          accessibilityLabel={hasVariant ? L().sport.setRow.variantOf(index + 1, set.variant ?? null) : undefined}
          disabled={!hasVariant}
          style={[styles.index, { width: indexWidth(fields) }]}
          onPress={onPickVariant}
        >
          <Text style={[styles.indexText, { color: theme.colors.inkSecondary }]}>{index + 1}</Text>
          {hasVariant ? (
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              style={[styles.variantText, { color: set.variant ? theme.colors.accentText : theme.colors.inkDisabled }]}
            >
              {set.variant ?? L().sport.setRow.normal}
            </Text>
          ) : null}
        </Pressable>
        <View style={styles.fields}>{fields.map((key) => (key === 'variant' ? null : field(key)))}</View>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: completed }}
          accessibilityLabel={L().sport.setRow.setState(index + 1, completed)}
          hitSlop={4}
          style={[
            styles.check,
            { borderColor: completed ? theme.colors.accent : theme.colors.borderHairline },
            completed && { backgroundColor: theme.colors.accent },
          ]}
          onPress={() => void toggle()}
        >
          {completed ? <Icon name="check" size={20} strokeWidth={3} color={theme.colors.accentForeground} /> : null}
        </Pressable>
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
  wrapper: {
    paddingVertical: 3,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  index: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indexText: {
    fontSize: 14,
    fontWeight: '600',
  },
  variantText: {
    fontSize: 9,
    fontWeight: '600',
  },
  fields: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  columnTitle: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.4,
    textAlign: 'center',
  },
  checkSpace: {
    width: 40,
  },
  input: {
    minWidth: 0,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 2,
    fontSize: 15,
    textAlign: 'center',
  },
  muted: {
    opacity: 0.7,
  },
  check: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  folded: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
  },
  foldedIndex: {
    width: 22,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  foldedText: {
    flex: 1,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  error: {
    fontSize: 12,
    marginLeft: 28,
    marginTop: 2,
  },
});
