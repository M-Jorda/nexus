import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, BackHandler, Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  currentSetOf,
  entryBlocks,
  followingSetOf,
  isBlockDone,
  isBlockSkipped,
  nextBlockLeft,
  resumeBlock,
  sectionIdOf,
  sectionMode,
  timedSetsLeft,
  type SetRef,
  type WorkoutExercise,
  type WorkoutLog,
  type WorkoutSet,
} from '@nexus/types';
import type { SetValues } from '../../../offline/training-repo';
import type { SetField } from '../../../lib/set-fields';
import type { ClockMode, EntryPlan } from '../../../lib/training-prefs';
import { formatDurationInput } from '../../../lib/training-format';
import type { RegisterClock, RegisterFlush, SetClockHandle } from '../SetRow';
import { SetClockBar } from '../SetClockBar';
import { useSetClockStore, type SetClockRun } from '../../../store/set-clock.store';
import { useRestTimerStore } from '../../../store/rest-timer.store';
import { useSessionClock } from '../useSessionClock';
import { supersetRounds } from '../SupersetBlock';
import { trainingErrorMessage } from '../trainingErrors';
import { RunningSet } from './RunningSet';
import { ExercisePanel } from './ExercisePanel';
import { SupersetPanel } from './SupersetPanel';
import { BottomSlot } from './BottomSlot';
import { SectionList, type TypedDurations } from './SectionList';
import { SessionPlan, type PlanActions } from './SessionPlan';
import { planTag } from './summaries';
import { SyncDot } from '../../ui/SyncDot';
import { useKeyboardOverlap } from '../../ui/useKeyboardOverlap';
import { Icon } from '../../ui/Icon';
import { useTheme } from '../../../theme/useTheme';
import { L } from '../../../i18n';

// Story 30.2 — the set a list item without any gets when checked, until stored.
const emptySetId = (entry: WorkoutExercise) => `empty:${entry.id}`;
const emptySet = (entry: WorkoutExercise): WorkoutSet => ({
  id: emptySetId(entry),
  position: 0,
  reps: null,
  weightKg: null,
  durationSec: null,
  distanceM: null,
  elevationM: null,
  rpe: null,
  completedAt: null,
});

// What is to do, in words: "série 3", "Élévations, tour 2".
function describe(ref: SetRef<WorkoutExercise>, superset: boolean, sameBlock: boolean): string {
  const name = ref.entry.exercise.name;
  if (superset) return L().sport.running.setOfRound(name, ref.index + 1);
  if (sameBlock && ref.index > 0) return L().sport.running.setNumber(ref.index + 1);
  return ref.index === 0 ? name : L().sport.running.setOfExercise(name, ref.index + 1);
}

// Story 30.1 — the running session: one exercise or superset at a time, the set
// to do always at the same place, the rest in a slot of constant height. The
// screen (app/workouts/[id].tsx) keeps the data, the writes and the sheets.
export function RunningSession({
  workout,
  elapsedSeconds,
  paused,
  previousByEntry,
  fieldsByEntry,
  assistByEntry,
  clockByEntry,
  planByEntry,
  supersetRests,
  rest,
  error,
  plan,
  onBack,
  onTogglePause,
  onFinish,
  onSaveSet,
  onToggleSet,
  onAddSet,
  onPickVariant,
  onOpenMenu,
  onOpenProgress,
  onExplainCoach,
  onDismissCoach,
  onSaveSuperset,
  onAddToSuperset,
  registerFlush,
  skipped,
  sectionName,
  onSkip,
  onCheckEmpty,
  onSetDuration,
}: {
  workout: WorkoutLog;
  elapsedSeconds: number | null;
  paused: boolean;
  previousByEntry: Map<string, WorkoutSet[]>;
  fieldsByEntry: Map<string, SetField[]>;
  assistByEntry: Map<string, boolean>;
  clockByEntry: Map<string, ClockMode>;
  planByEntry: Map<string, EntryPlan>;
  supersetRests: (group: WorkoutExercise[]) => { between: number; round: number | null };
  rest: { endsAt: number | null; lengthMs: number; add: (seconds: number) => void; skip: () => void };
  error: string | null;
  plan: PlanActions;
  onBack: () => void;
  onTogglePause: () => void;
  onFinish: () => void;
  onSaveSet: (set: WorkoutSet, values: SetValues) => Promise<void>;
  // `exercises`: the session as shown when the check was touched.
  onToggleSet: (
    entry: WorkoutExercise,
    set: WorkoutSet,
    completed: boolean,
    exercises: WorkoutExercise[],
  ) => Promise<void>;
  onAddSet: (entry: WorkoutExercise) => void;
  onPickVariant: (set: WorkoutSet) => void;
  onOpenMenu: (entry: WorkoutExercise) => void;
  onOpenProgress: (exerciseId: string) => void;
  onExplainCoach: (exerciseId: string) => void;
  onDismissCoach: (entry: WorkoutExercise) => void;
  onSaveSuperset: (block: WorkoutExercise[]) => void;
  onAddToSuperset: (supersetId: string) => void;
  registerFlush: RegisterFlush;
  // Story 30.2 — the sections passed over (undefined: not read yet).
  skipped: string[] | undefined;
  sectionName: (sectionId: string) => string;
  onSkip: (sectionId: string, skip: boolean) => void;
  // List mode: an exercise without any set checked, and its duration typed.
  onCheckEmpty: (entry: WorkoutExercise) => Promise<void>;
  onSetDuration: (entry: WorkoutExercise, seconds: number | null) => Promise<void>;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardOverlap();

  // Mel, 2026-10-06 — a check shows on the tap; the stored set catches up.
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const entries = useMemo(
    () =>
      workout.exercises.map((entry) => ({
        ...entry,
        // A list item without any set, checked: stands for the set being made.
        sets: (entry.sets.length === 0 && pending[emptySetId(entry)] ? [emptySet(entry)] : entry.sets).map((set) => {
          const checked = pending[set.id];
          if (checked === undefined) return set;
          return { ...set, completedAt: checked ? (set.completedAt ?? new Date().toISOString()) : null };
        }),
      })),
    [workout.exercises, pending],
  );
  useEffect(() => {
    const stored = new Map(
      workout.exercises.flatMap((entry) => entry.sets).map((set) => [set.id, set.completedAt !== null]),
    );
    const empty = new Set(workout.exercises.filter((entry) => entry.sets.length === 0).map(emptySetId));
    setPending((current) => {
      const left = Object.entries(current).filter(
        ([id, checked]) => empty.has(id) || (stored.has(id) && stored.get(id) !== checked),
      );
      return left.length === Object.keys(current).length ? current : Object.fromEntries(left);
    });
  }, [workout.exercises]);

  const blocks = entryBlocks(entries);
  // The block shown, by one of its entries (it survives a reorder).
  const [focusId, setFocusId] = useState<string | null>(null);
  const focused = blocks.findIndex((block) => block.some((entry) => entry.id === focusId));
  const passed = skipped ?? [];
  const current = focused >= 0 ? focused : resumeBlock(blocks, passed);
  const block: WorkoutExercise[] | undefined = blocks[current];
  useEffect(() => {
    // Not before the skipped sections are known: the screen would open on one.
    if (skipped !== undefined && focused < 0 && block) setFocusId(block[0]!.id);
  }, [skipped, focused, block]);

  // The section shown just skipped: on to the next one left to do.
  const skippedBefore = useRef(skipped);
  useEffect(() => {
    const before = skippedBefore.current;
    skippedBefore.current = skipped;
    if (!before || !skipped || !block) return;
    if (!isBlockSkipped(block, skipped) || isBlockSkipped(block, before)) return;
    const next = nextBlockLeft(blocks, current, skipped);
    if (next >= 0) setFocusId(blocks[next]![0]!.id);
    // Only when the skipped sections change.
  }, [skipped]);

  // Story 30.2 — a warm-up or stretches: the whole section on screen.
  const section = block ? sectionIdOf(block[0]!) : null;
  const listMode = !!block && sectionMode(block[0]!.section) === 'list';
  const sectionEntries = entries.filter((entry) => sectionIdOf(entry) === section);
  const sectioned = entries.some((entry) => sectionIdOf(entry) !== 'main');

  // An exercise added while the one shown is finished: shown at once.
  const known = useRef(new Set(workout.exercises.map((entry) => entry.id)));
  useEffect(() => {
    const added = workout.exercises.find((entry) => !known.current.has(entry.id));
    known.current = new Set(workout.exercises.map((entry) => entry.id));
    if (added && (!block || isBlockDone(block))) setFocusId(added.id);
    // Only when the session's exercises change.
  }, [workout.exercises]);

  // A past (or coming) set touched, to correct or uncheck it.
  const [pickedId, setPickedId] = useState<string | null>(null);
  const toDo = block ? currentSetOf(block) : null;
  const picked = block?.flatMap((entry) => entry.sets).find((set) => set.id === pickedId) ?? null;
  const activeId = picked?.id ?? toDo?.set.id ?? null;
  const activeEntry = block?.find((entry) => entry.sets.some((set) => set.id === activeId)) ?? block?.[0];

  const [checkError, setCheckError] = useState<string | null>(null);
  const busy = useRef(new Set<string>());

  function forget(setId: string): void {
    setPending(({ [setId]: _gone, ...left }) => left);
  }

  async function toggle(
    entry: WorkoutExercise,
    set: WorkoutSet,
    completed: boolean,
    ready: Promise<boolean>,
  ): Promise<void> {
    if (busy.current.has(set.id)) return;
    busy.current.add(set.id);
    const before = entries;
    const back = block![0]!.id;
    // Touching a skipped section takes it back.
    if (passed.includes(sectionIdOf(entry))) onSkip(sectionIdOf(entry), false);
    setPickedId(null);
    setCheckError(null);
    setPending((value) => ({ ...value, [set.id]: completed }));
    // The last set of the block: on to the next one left to do.
    if (completed) {
      const after = entryBlocks(
        before.map((other) => ({
          ...other,
          sets: other.sets.map((one) => (one.id === set.id ? { ...one, completedAt: new Date().toISOString() } : one)),
        })),
      );
      const next = isBlockDone(after[current]!) ? nextBlockLeft(after, current, passed) : -1;
      if (next >= 0) setFocusId(after[next]![0]!.id);
    }
    const undo = (message: string) => {
      forget(set.id);
      setFocusId(back);
      setCheckError(message);
    };
    try {
      if (await ready) await onToggleSet(entry, set, completed, before);
      else undo(L().sport.errors.value);
    } catch (err) {
      undo(trainingErrorMessage(err));
    } finally {
      busy.current.delete(set.id);
    }
  }

  // List mode: sets checked together (one touch per exercise, or its timer),
  // no value needed, no rest.
  async function checkSets(entry: WorkoutExercise, sets: WorkoutSet[], completed: boolean): Promise<void> {
    // The stand-in of an empty item has nothing stored to uncheck.
    const targets = sets.filter((set) => !busy.current.has(set.id) && (completed || set.id !== emptySetId(entry)));
    if (targets.length === 0) return;
    targets.forEach((set) => busy.current.add(set.id));
    const before = entries;
    const back = block?.[0]!.id;
    const own = sectionIdOf(entry);
    const ids = new Set(targets.map((set) => set.id));
    setCheckError(null);
    if (passed.includes(own)) onSkip(own, false);
    setPending((value) => ({ ...value, ...Object.fromEntries(targets.map((set) => [set.id, completed])) }));
    // The section finished: on to the next one left to do.
    if (completed && section === own) {
      const after = entryBlocks(
        before.map((other) => ({
          ...other,
          sets: (other.id === entry.id && other.sets.length === 0 ? targets : other.sets).map((one) =>
            ids.has(one.id) ? { ...one, completedAt: new Date().toISOString() } : one,
          ),
        })),
      );
      const here = after
        .map((other, index) => ({ other, index }))
        .filter((item) => sectionIdOf(item.other[0]!) === own);
      const left = here.find((item) => !isBlockDone(item.other))?.index;
      const next = left ?? (here.length > 0 ? nextBlockLeft(after, here[here.length - 1]!.index, passed) : -1);
      if (next >= 0) setFocusId(after[next]![0]!.id);
    }
    let stored = 0;
    try {
      for (const set of targets) {
        if (set.id === emptySetId(entry)) await onCheckEmpty(entry);
        else await onToggleSet(entry, set, completed, before);
        stored += 1;
      }
    } catch (err) {
      targets.slice(stored).forEach((set) => forget(set.id));
      if (back) setFocusId(back);
      setCheckError(trainingErrorMessage(err));
    } finally {
      targets.forEach((set) => busy.current.delete(set.id));
    }
  }

  // One timer at a time for this session's lists, kept outside the screen as
  // the sets' chronos are.
  const listKey = `list:${workout.id}`;
  const listRun: SetClockRun | null = useSetClockStore((state) => state.runs[listKey] ?? null);
  const now = useSessionClock(listRun !== null, 250);

  // `typed`: durations just typed, by exercise, which `scope` may not have yet.
  function startTimer(scope: WorkoutExercise[], chain: boolean, except?: string, typed?: TypedDurations): void {
    const timed = scope.map((entry) => {
      const seconds = typed?.get(entry.id);
      if (seconds === undefined) return entry;
      return {
        ...entry,
        sets: entry.sets.map((set) => (set.completedAt === null ? { ...set, durationSec: seconds } : set)),
      };
    });
    const first = timedSetsLeft(timed).find((item) => item.set.id !== except);
    if (!first) return;
    useSetClockStore.getState().start(listKey, {
      setId: first.set.id,
      index: first.index,
      start: Date.now(),
      target: first.seconds,
      chain,
    });
  }
  const stopTimer = () => useSetClockStore.getState().stop(listKey);

  // A chain belongs to its section: left (picked in the plan, or on to the
  // next one), it stops.
  useEffect(() => {
    // Not before the block shown is settled (the screen opening).
    if (!listRun?.chain || focused < 0) return;
    const own = entries.find((entry) => entry.sets.some((set) => set.id === listRun.setId));
    if (!own || sectionIdOf(own) !== section) stopTimer();
  }, [listRun, section, focused]);

  function checkEntry(entry: WorkoutExercise, completed: boolean): void {
    if (listRun && entry.sets.some((set) => set.id === listRun.setId)) stopTimer();
    const sets =
      entry.sets.length === 0
        ? [emptySet(entry)]
        : entry.sets.filter((set) => (set.completedAt !== null) !== completed);
    void checkSets(entry, sets, completed);
  }

  // As the minuteur: a short beep at 3, 2 and 1, a long one at zero; the set
  // checked, then the next one — the exercise's, or any when chaining.
  const lastTick = useRef<string | null>(null);
  useEffect(() => {
    if (!listRun || listRun.target === null) return;
    const left = Math.ceil(listRun.target - (now - listRun.start) / 1000);
    if (left > 0) {
      const tick = `${listRun.setId}:${left}`;
      if (left <= 3 && lastTick.current !== tick) {
        lastTick.current = tick;
        useRestTimerStore.getState().beep('tick');
      }
      return;
    }
    stopTimer();
    const entry = entries.find((other) => other.sets.some((set) => set.id === listRun.setId));
    const set = entry?.sets.find((other) => other.id === listRun.setId);
    if (!entry || !set) return;
    // Ended while the screen was away: checked, without a beep or a next one.
    const onTime = left > -2;
    if (onTime) useRestTimerStore.getState().beep('end');
    if (set.completedAt === null) void checkSets(entry, [set], true);
    if (!onTime) return;
    const scope = listRun.chain ? entries.filter((other) => sectionIdOf(other) === sectionIdOf(entry)) : [entry];
    startTimer(scope, !!listRun.chain, set.id);
    // Read at each tick of the timer.
  }, [now, listRun]);

  const clocks = useRef(new Map<string, SetClockHandle>());
  const registerClock = useCallback<RegisterClock>((setId, handle) => {
    if (handle) clocks.current.set(setId, handle);
    else clocks.current.delete(setId);
  }, []);

  // The running screen shows few rows: a chrono's set may have none.
  const clockRuns = useSetClockStore((state) => state.runs);
  function writeSeconds(setId: string, seconds: number): void {
    const set = workout.exercises.flatMap((entry) => entry.sets).find((other) => other.id === setId);
    if (set) void onSaveSet(set, { durationSec: seconds }).catch((err) => setCheckError(trainingErrorMessage(err)));
  }

  // After each check (and a change of exercise), back to the set to do when
  // the middle part scrolls.
  const contentRef = useRef<View>(null);
  const activeRef = useRef<View>(null);
  const viewport = useRef(0);
  const scrollY = useRef(0);
  const doneCount = block?.flatMap((entry) => entry.sets).filter((set) => set.completedAt !== null).length ?? 0;
  const blockId = block?.[0]!.id;
  // A list stays where it is from one of its exercises to the next.
  const shownId = listMode ? section : blockId;
  useEffect(() => {
    scrollY.current = 0;
    keyboard.scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [shownId]);
  useEffect(() => {
    const timer = setTimeout(() => {
      const content = contentRef.current;
      if (!content) return;
      activeRef.current?.measureLayout(content, (_x, y, _width, height) => {
        if (y >= scrollY.current && y + height <= scrollY.current + viewport.current) return;
        keyboard.scrollRef.current?.scrollTo({ y: Math.max(0, y - viewport.current / 3), animated: true });
      });
    }, 80);
    return () => clearTimeout(timer);
  }, [blockId, activeId, doneCount]);

  const [planOpen, setPlanOpen] = useState(false);
  useEffect(() => {
    if (!planOpen) return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      setPlanOpen(false);
      return true;
    });
    return () => back.remove();
  }, [planOpen]);

  function renderSet(entry: WorkoutExercise, shown: WorkoutSet, index: number, layout: 'table' | 'block') {
    // The stored set, not the one with the pending check: the row follows it.
    const set = workout.exercises.find((other) => other.id === entry.id)?.sets[index] ?? shown;
    const active = set.id === activeId;
    const done = shown.completedAt !== null;
    return (
      <RunningSet
        key={set.id}
        set={set}
        index={index}
        exerciseName={entry.exercise.name}
        fields={fieldsByEntry.get(entry.id) ?? []}
        assist={assistByEntry.get(entry.id) ?? false}
        loadUnit={entry.exercise.settings?.loadUnit}
        previous={previousByEntry.get(entry.id)?.[index]}
        layout={layout}
        active={active}
        done={done}
        rowRef={active && layout === 'table' ? activeRef : undefined}
        onSelect={() => setPickedId(set.id === toDo?.set.id ? null : set.id)}
        onCheck={(ready) => void toggle(entry, set, true, ready)}
        onUncheck={() => void toggle(entry, set, false, Promise.resolve(true))}
        onSave={(values) => onSaveSet(set, values)}
        onPickVariant={() => onPickVariant(set)}
        onFieldFocus={keyboard.reveal}
        registerFlush={registerFlush}
        registerClock={registerClock}
      />
    );
  }

  function clockBar() {
    if (!activeEntry || !(fieldsByEntry.get(activeEntry.id) ?? []).includes('duration')) return null;
    const open = activeEntry.sets.findIndex((set) => set.id === activeId && set.completedAt === null);
    const index = open >= 0 ? open : activeEntry.sets.findIndex((set) => set.completedAt === null);
    return (
      <SetClockBar
        key={activeEntry.id}
        clockKey={activeEntry.id}
        mode={clockByEntry.get(activeEntry.id) ?? 'stopwatch'}
        setIndex={index >= 0 ? index : null}
        setId={index >= 0 ? activeEntry.sets[index]!.id : null}
        lastSeconds={index >= 0 ? (previousByEntry.get(activeEntry.id)?.[index]?.durationSec ?? null) : null}
        clocks={clocks}
        onWrite={writeSeconds}
      />
    );
  }

  const clockShown = !!activeEntry && (fieldsByEntry.get(activeEntry.id) ?? []).includes('duration');

  // What the bottom slot says.
  const isSuperset = !listMode && (block?.length ?? 0) > 1;
  const following = block && !listMode ? followingSetOf(block) : null;
  // After a list: the next thing outside its section.
  const lastShown = listMode
    ? blocks.reduce((last, other, index) => (sectionIdOf(other[0]!) === section ? index : last), current)
    : current;
  const found = current >= 0 ? nextBlockLeft(blocks, lastShown, passed) : -1;
  const nextIndex = listMode && found >= 0 && sectionIdOf(blocks[found]![0]!) === section ? -1 : found;
  const nextBlock = blocks[nextIndex];
  const nextRef = nextBlock ? currentSetOf(nextBlock) : null;
  const listDone = sectionEntries.filter((entry) => isBlockDone([entry])).length;
  const next = {
    resting: toDo && !listMode ? describe(toDo, isSuperset, true) : null,
    idle: following
      ? describe(following, isSuperset, true)
      : nextRef
        ? describe(nextRef, nextBlock!.length > 1, false)
        : (nextBlock?.[0]?.exercise.name ??
          // A list not finished at the session's end: where it stands.
          (listMode && listDone < sectionEntries.length
            ? `${sectionName(section!)} · ${L().sport.sections.progress(listDone, sectionEntries.length)}`
            : null)),
  };

  const rounds = block && isSuperset ? supersetRounds(block) : null;
  const elapsed = elapsedSeconds === null ? '' : formatDurationInput(Math.max(0, Math.floor(elapsedSeconds)));
  const finish = () => {
    Keyboard.dismiss();
    onFinish();
  };
  const shownError = checkError ?? error;

  return (
    <View
      ref={keyboard.ref}
      onLayout={keyboard.onLayout}
      style={[
        styles.screen,
        {
          backgroundColor: theme.colors.surfaceBase,
          paddingTop: insets.top,
          paddingBottom: keyboard.overlap > 0 ? keyboard.overlap : insets.bottom,
        },
      ]}
    >
      <View style={styles.screen}>
        <View style={styles.screen} importantForAccessibility={planOpen ? 'no-hide-descendants' : 'auto'}>
          <View style={styles.top}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={L().sport.running.back}
              style={styles.iconButton}
              onPress={onBack}
            >
              <Icon name="chevronLeft" size={22} color={theme.colors.inkSecondary} />
            </Pressable>
            <Text style={[styles.elapsed, { color: paused ? theme.colors.accentText : theme.colors.inkPrimary }]}>
              {elapsed}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={paused ? L().sport.pause.resumeLabel : L().sport.pause.pauseLabel}
              style={styles.pause}
              onPress={onTogglePause}
            >
              <Icon
                name={paused ? 'play' : 'pause'}
                size={18}
                color={paused ? theme.colors.accentText : theme.colors.inkPrimary}
              />
              {paused ? (
                <Text style={[styles.small, { color: theme.colors.accentText }]}>{L().sport.pause.resume}</Text>
              ) : null}
            </Pressable>
            <View style={styles.spacer} />
            <SyncDot />
            <Pressable
              accessibilityRole="button"
              style={[styles.finish, { borderColor: theme.colors.borderHairline }]}
              onPress={finish}
            >
              <Text style={[styles.small, { color: theme.colors.inkSecondary }]}>{L().sport.running.finish}</Text>
            </Pressable>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={L().sport.running.openPlan}
            style={styles.progress}
            onPress={() => {
              Keyboard.dismiss();
              setPlanOpen(true);
            }}
          >
            <View style={styles.segments}>
              {blocks.map((other, index) => (
                <View
                  key={other[0]!.id}
                  style={[
                    styles.segment,
                    // A wider gap between two sections.
                    index > 0 && sectionIdOf(blocks[index - 1]![0]!) !== sectionIdOf(other[0]!) && styles.newSection,
                    isBlockSkipped(other, passed) && !isBlockDone(other) && styles.skipped,
                    {
                      backgroundColor:
                        index === current || (listMode && sectionIdOf(other[0]!) === section && !isBlockDone(other))
                          ? theme.colors.accent
                          : isBlockDone(other)
                            ? theme.colors.success
                            : theme.colors.borderHairline,
                    },
                  ]}
                />
              ))}
            </View>
            <View style={styles.progressTexts}>
              <Text numberOfLines={1} style={[styles.small, styles.spacer, { color: theme.colors.inkSecondary }]}>
                {block && sectioned ? `${sectionName(section!)} · ` : ''}
                {block ? L().sport.running.position(current + 1, blocks.length) : L().sport.running.noExercise}
                {rounds && rounds.total > 0
                  ? L().sport.running.round(Math.min(rounds.done + 1, rounds.total), rounds.total)
                  : ''}
              </Text>
              <Text style={[styles.small, { color: theme.colors.inkSecondary }]}>{L().sport.running.plan} ›</Text>
            </View>
          </Pressable>

          <ScrollView
            ref={keyboard.scrollRef}
            onScroll={(event) => {
              scrollY.current = event.nativeEvent.contentOffset.y;
              keyboard.onScroll(event);
            }}
            onLayout={(event) => {
              viewport.current = event.nativeEvent.layout.height;
            }}
            scrollEventThrottle={16}
            keyboardShouldPersistTaps="handled"
          >
            <View ref={contentRef} collapsable={false} style={styles.content}>
              {!block ? (
                <Pressable accessibilityRole="button" style={styles.link} onPress={plan.onAddExercise}>
                  <Text style={[styles.linkText, { color: theme.colors.accentText }]}>
                    {L().sport.session.addExercise}
                  </Text>
                </Pressable>
              ) : listMode ? (
                <SectionList
                  key={section}
                  title={sectionName(section!)}
                  entries={sectionEntries}
                  run={listRun}
                  now={now}
                  onCheck={checkEntry}
                  onTimer={(entry, typed) => {
                    const mine = !!listRun && entry.sets.some((set) => set.id === listRun.setId);
                    stopTimer();
                    if (!mine) startTimer([entry], false, undefined, typed);
                  }}
                  onChain={(typed) => {
                    const chaining = !!listRun?.chain;
                    stopTimer();
                    if (!chaining) startTimer(sectionEntries, true, undefined, typed);
                  }}
                  onDuration={onSetDuration}
                  onOpenMenu={onOpenMenu}
                  onFieldFocus={keyboard.reveal}
                  registerFlush={registerFlush}
                />
              ) : isSuperset ? (
                <SupersetPanel
                  key={blockId}
                  entries={block}
                  previousByEntry={previousByEntry}
                  tags={new Map(block.map((entry) => [entry.id, planTag(entry, planByEntry.get(entry.id))]))}
                  activeSetId={activeId}
                  activeIndex={toDo?.index ?? Math.max(0, (rounds?.total ?? 1) - 1)}
                  rests={supersetRests(block)}
                  activeRef={activeRef}
                  renderSet={renderSet}
                  clock={clockBar()}
                  onSelect={(set) => setPickedId(set.id === toDo?.set.id ? null : set.id)}
                  onOpenMenu={onOpenMenu}
                  onOpenProgress={(entry) => onOpenProgress(entry.exercise.id)}
                  onAddSet={onAddSet}
                  onSupersetMenu={() =>
                    Alert.alert(L().sport.running.supersetOptions, undefined, [
                      { text: L().common.cancel, style: 'cancel' },
                      { text: L().sport.savedSupersets.saveLabel, onPress: () => onSaveSuperset(block) },
                      { text: L().sport.bits.addToSuperset, onPress: () => onAddToSuperset(block[0]!.supersetId!) },
                    ])
                  }
                  onExplainCoach={(entry) => onExplainCoach(entry.exercise.id)}
                  onDismissCoach={onDismissCoach}
                />
              ) : (
                <ExercisePanel
                  key={blockId}
                  entry={block[0]!}
                  previous={previousByEntry.get(block[0]!.id) ?? []}
                  fields={fieldsByEntry.get(block[0]!.id) ?? []}
                  assist={assistByEntry.get(block[0]!.id) ?? false}
                  tag={planTag(block[0]!, planByEntry.get(block[0]!.id))}
                  activeSetId={activeId}
                  renderSet={renderSet}
                  clock={clockBar()}
                  onOpenMenu={() => onOpenMenu(block[0]!)}
                  onOpenProgress={() => onOpenProgress(block[0]!.exercise.id)}
                  onAddSet={() => onAddSet(block[0]!)}
                  onExplainCoach={() => onExplainCoach(block[0]!.exercise.id)}
                  onDismissCoach={() => onDismissCoach(block[0]!)}
                />
              )}
              {!listMode && picked && picked.id !== toDo?.set.id ? (
                <Pressable
                  accessibilityRole="button"
                  style={styles.link}
                  onPress={() => {
                    Keyboard.dismiss();
                    setPickedId(null);
                  }}
                >
                  <Text style={[styles.linkText, { color: theme.colors.accentText }]}>
                    {L().sport.running.backToCurrent}
                  </Text>
                </Pressable>
              ) : null}
              {shownError ? (
                <Text accessibilityLiveRegion="polite" style={[styles.small, { color: theme.colors.danger }]}>
                  {shownError}
                </Text>
              ) : null}
            </View>
          </ScrollView>
        </View>

        {planOpen ? (
          <SessionPlan
            blocks={blocks}
            current={current}
            elapsed={elapsed}
            error={shownError}
            skipped={passed}
            sectionName={sectionName}
            onPick={(chosen) => {
              if (isBlockSkipped(chosen, passed)) onSkip(sectionIdOf(chosen[0]!), false);
              setFocusId(chosen[0]!.id);
              setPickedId(null);
              setPlanOpen(false);
            }}
            onClose={() => {
              Keyboard.dismiss();
              setPlanOpen(false);
            }}
            onFinish={finish}
            actions={plan}
          />
        ) : null}
      </View>

      {/* The chronos of the other exercises: unseen, they still beep and note the time. */}
      <View style={styles.unseen} importantForAccessibility="no-hide-descendants">
        {entries
          .filter((entry) => clockRuns[entry.id] && !(!listMode && entry.id === activeEntry?.id && clockShown))
          .map((entry) => (
            <SetClockBar
              key={entry.id}
              clockKey={entry.id}
              mode={clockByEntry.get(entry.id) ?? 'stopwatch'}
              setId={null}
              setIndex={null}
              lastSeconds={null}
              clocks={clocks}
              onWrite={writeSeconds}
            />
          ))}
      </View>

      {/* Not over the keyboard: the field typed in needs the room. */}
      {keyboard.overlap > 0 || (planOpen && rest.endsAt === null) ? null : (
        <BottomSlot
          endsAt={rest.endsAt}
          lengthMs={rest.lengthMs}
          emom={!listMode && !!activeEntry && planByEntry.get(activeEntry.id)?.emomSec != null}
          next={next}
          allDone={blocks.length > 0 && blocks.every((other) => isBlockDone(other) || isBlockSkipped(other, passed))}
          onAdd={rest.add}
          onSkip={rest.skip}
          onFinish={finish}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  unseen: { display: 'none' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 4, paddingRight: 12, paddingTop: 6 },
  iconButton: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  elapsed: { fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  pause: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 44, minHeight: 44, justifyContent: 'center' },
  spacer: { flex: 1 },
  finish: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderWidth: 1, borderRadius: 10 },
  small: { fontSize: 13 },
  progress: { gap: 6, paddingHorizontal: 16, paddingVertical: 10 },
  segments: { flexDirection: 'row', gap: 4, minHeight: 8 },
  segment: { flex: 1, height: 8, borderRadius: 4 },
  newSection: { marginLeft: 6 },
  skipped: { opacity: 0.35 },
  progressTexts: { flexDirection: 'row', gap: 8 },
  content: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 10, gap: 10 },
  link: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontSize: 15, fontWeight: '600' },
});
