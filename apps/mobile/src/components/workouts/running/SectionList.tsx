import { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { timedSetsLeft, type WorkoutExercise } from '@nexus/types';
import { TextField } from '../../ui/TextField';
import { formatDurationInput, parseDurationInput } from '../../../lib/training-format';
import type { SetClockRun } from '../../../store/set-clock.store';
import type { RegisterFlush } from '../SetRow';
import { useTheme } from '../../../theme/useTheme';
import { Icon } from '../../ui/Icon';
import { L } from '../../../i18n';

// Durations typed and perhaps not stored yet, by exercise.
export type TypedDurations = ReadonlyMap<string, number | null>;

interface DurationHandle {
  // What is typed or being stored; undefined when there is nothing of the kind.
  pending: () => number | null | undefined;
  commit: () => Promise<boolean>;
}

// Story 30.2 — list mode (warm-up, stretches): the whole section as one list, a
// row per exercise with one check for all its sets, a timer for the ones with a
// duration, « Enchaîner » to run them one after the other. No load, no reps.
export function SectionList({
  title,
  entries,
  run,
  now,
  onCheck,
  onTimer,
  onChain,
  onDuration,
  onOpenMenu,
  onFieldFocus,
  registerFlush,
}: {
  title: string;
  // As shown: checked on the tap.
  entries: WorkoutExercise[];
  // The timer running in this session's lists, and the time it is read at.
  run: SetClockRun | null;
  now: number;
  onCheck: (entry: WorkoutExercise, completed: boolean) => void;
  // Starts the exercise's timer, or stops the one running.
  onTimer: (entry: WorkoutExercise, typed: TypedDurations) => void;
  onChain: (typed: TypedDurations) => void;
  onDuration: (entry: WorkoutExercise, seconds: number | null) => Promise<void>;
  onOpenMenu: (entry: WorkoutExercise) => void;
  onFieldFocus: () => void;
  registerFlush: RegisterFlush;
}) {
  const theme = useTheme();
  const texts = L().sport.sections;
  const running = run && entries.some((entry) => entry.sets.some((set) => set.id === run.setId)) ? run : null;
  const left = running?.target != null ? Math.max(0, Math.ceil(running.target - (now - running.start) / 1000)) : 0;

  const fields = useRef(new Map<string, DurationHandle>());
  const register = useCallback((entryId: string, handle: DurationHandle | null) => {
    if (handle) fields.current.set(entryId, handle);
    else fields.current.delete(entryId);
  }, []);

  // A timer starts on what is on screen: the fields are read (before the
  // keyboard goes) and stored first.
  async function afterTyped(start: (typed: TypedDurations) => void): Promise<void> {
    const typed = new Map<string, number | null>();
    const commits: Array<Promise<boolean>> = [];
    for (const [entryId, field] of fields.current) {
      const value = field.pending();
      if (value !== undefined) typed.set(entryId, value);
      commits.push(field.commit());
    }
    Keyboard.dismiss();
    if ((await Promise.all(commits)).every(Boolean)) start(typed);
  }

  return (
    <View style={styles.panel}>
      <Text accessibilityRole="header" numberOfLines={2} style={[styles.title, { color: theme.colors.inkPrimary }]}>
        {title}
      </Text>
      {running || timedSetsLeft(entries).length > 0 ? (
        <Pressable
          accessibilityRole="button"
          style={[styles.chain, { borderColor: running?.chain ? theme.colors.accent : theme.colors.borderHairline }]}
          onPress={() => void afterTyped(onChain)}
        >
          <Icon name={running?.chain ? 'stop' : 'play'} size={14} color={theme.colors.accentText} />
          <Text style={[styles.chainText, { color: theme.colors.accentText }]}>
            {running?.chain ? texts.stop : texts.chain}
          </Text>
        </Pressable>
      ) : null}
      {entries.map((entry) => {
        const done = entry.sets.length > 0 && entry.sets.every((set) => set.completedAt !== null);
        const mine = !!running && entry.sets.some((set) => set.id === running.setId);
        const source = entry.sets.find((set) => set.completedAt === null) ?? entry.sets[0];
        const seconds = source?.durationSec ?? null;
        const timed = entry.exercise.trackingType === 'DURATION' || entry.sets.some((set) => set.durationSec !== null);
        return (
          <View
            key={entry.id}
            style={[
              styles.row,
              {
                backgroundColor: theme.colors.surfaceRaised,
                borderColor: mine ? theme.colors.accent : theme.colors.surfaceRaised,
              },
            ]}
          >
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: done }}
              accessibilityLabel={texts.check(entry.exercise.name, done)}
              hitSlop={6}
              style={[
                styles.check,
                { borderColor: done ? theme.colors.accent : theme.colors.borderHairline },
                done && { backgroundColor: theme.colors.accent },
              ]}
              onPress={() => onCheck(entry, !done)}
            >
              {done ? <Icon name="check" size={20} strokeWidth={3} color={theme.colors.accentForeground} /> : null}
            </Pressable>
            <Text
              numberOfLines={2}
              style={[styles.name, { color: done ? theme.colors.inkSecondary : theme.colors.inkPrimary }]}
            >
              {entry.exercise.name}
              {entry.sets.length > 1 ? ` · ${entry.sets.length} ×` : ''}
            </Text>
            {mine ? (
              <Text style={[styles.countdown, { color: theme.colors.accentText }]}>{formatDurationInput(left)}</Text>
            ) : timed ? (
              <DurationField
                entryId={entry.id}
                label={texts.durationOf(entry.exercise.name)}
                seconds={seconds}
                onSave={(value) => onDuration(entry, value)}
                onFocus={onFieldFocus}
                register={register}
                registerFlush={registerFlush}
              />
            ) : null}
            {mine || timedSetsLeft([entry]).length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={(mine ? texts.stopTimer : texts.timer)(entry.exercise.name)}
                style={styles.iconButton}
                onPress={() => void afterTyped((typed) => onTimer(entry, typed))}
              >
                <Icon name={mine ? 'stop' : 'timer'} size={18} color={theme.colors.accentText} />
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={L().sport.exerciseRow.optionsOf(entry.exercise.name)}
              style={styles.iconButton}
              onPress={() => onOpenMenu(entry)}
            >
              <Text style={[styles.more, { color: theme.colors.inkSecondary }]}>⋯</Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

// An item's duration, typed once for its sets left to do.
function DurationField({
  entryId,
  label,
  seconds,
  onSave,
  onFocus,
  register,
  registerFlush,
}: {
  entryId: string;
  label: string;
  seconds: number | null;
  onSave: (seconds: number | null) => Promise<void>;
  onFocus: () => void;
  register: (entryId: string, handle: DurationHandle | null) => void;
  registerFlush: RegisterFlush;
}) {
  const theme = useTheme();
  const [typed, setTyped] = useState<string | null>(null);
  const typedRef = useRef<string | null>(null);
  const change = (value: string | null) => {
    typedRef.current = value;
    setTyped(value);
  };

  const saving = useRef<{ value: number | null; done: Promise<void> } | null>(null);

  async function commit(): Promise<boolean> {
    const text = typedRef.current;
    if (text === null) {
      await saving.current?.done;
      return true;
    }
    const value = parseDurationInput(text);
    change(null);
    if (value === undefined) return false;
    if (value !== seconds) {
      const save = { value, done: onSave(value) };
      saving.current = save;
      await save.done;
      if (saving.current === save) saving.current = null;
    }
    return true;
  }
  const pending = () => (typedRef.current === null ? saving.current?.value : parseDurationInput(typedRef.current));
  const commitRef = useRef(commit);
  const pendingRef = useRef(pending);
  useEffect(() => {
    commitRef.current = commit;
    pendingRef.current = pending;
  });
  useEffect(() => {
    const key = `list-${entryId}`;
    registerFlush(key, () => commitRef.current());
    register(entryId, { pending: () => pendingRef.current(), commit: () => commitRef.current() });
    return () => {
      register(entryId, null);
      registerFlush(key, null);
      // Leaving the list without a blur: stored all the same.
      void commitRef.current();
    };
  }, [entryId, register, registerFlush]);

  return (
    <TextField
      accessibilityLabel={label}
      value={typed ?? formatDurationInput(seconds)}
      placeholder="–"
      placeholderTextColor={theme.colors.inkDisabled}
      keyboardType="number-pad"
      returnKeyType="done"
      selectTextOnFocus
      onFocus={onFocus}
      onChangeText={change}
      onBlur={() => void commit()}
      style={[styles.input, { color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline }]}
    />
  );
}

const styles = StyleSheet.create({
  panel: { gap: 8 },
  title: { fontSize: 22, fontWeight: '800', paddingHorizontal: 4 },
  chain: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
  },
  chainText: { fontSize: 15, fontWeight: '600' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 56,
    borderWidth: 1,
    borderRadius: 12,
    paddingLeft: 10,
  },
  check: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  name: { flex: 1, fontSize: 15 },
  countdown: { fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  input: {
    width: 64,
    height: 44,
    borderWidth: 1,
    borderRadius: 10,
    padding: 0,
    fontSize: 16,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  iconButton: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  more: { fontSize: 22 },
});
