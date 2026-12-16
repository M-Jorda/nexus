import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../../src/components/ui/TextField';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import {
  entryBlocks,
  type WorkoutExercise,
  type WorkoutSet,
  orderBySection,
  sectionIdOf,
  sectionMode,
  storedSection,
} from '@nexus/types';
import * as trainingRepo from '../../src/offline/training-repo';
import { classifyMuscles, dismissCoach, reviewWorkout } from '../../src/training/coach-ai';
import { isDeviceOnline } from '../../src/offline/network-monitor';
import { CoachReviewCard } from '../../src/components/workouts/CoachReviewCard';
import { RecordsCard } from '../../src/components/workouts/RecordsCard';
import { sessionRecords } from '../../src/lib/exercise-insights';
import {
  SET_FIELD_LABELS,
  SET_FIELD_METRIC,
  filledSetFields,
  getFieldChoice,
  holdsField,
  setFieldChoice,
  shownSetFields,
  toggledChoice,
  type FieldChoice,
  type SetField,
  SKILL_FIELDS,
} from '../../src/lib/set-fields';
import type { SetValues } from '../../src/offline/training-repo';
import { TRAINING_KEY, useWorkoutTree } from '../../src/hooks/useTraining';
import { localSessionKcal } from '../../src/offline/energy-repo';
import {
  effortTone,
  formatDurationInput,
  formatElapsed,
  formatShortDate,
  isInProgress,
  isNotStartedToday,
  sessionDurationSeconds,
} from '../../src/lib/training-format';
import { todayDateKey } from '../../src/lib/format';
import { SkeletonRow } from '../../src/components/ui/SkeletonRow';
import { ExerciseRow } from '../../src/components/workouts/ExerciseRow';
import { ExerciseMenuSheet } from '../../src/components/workouts/ExerciseMenuSheet';
import { CoachNoteSheet } from '../../src/components/workouts/CoachNoteSheet';
import { FormCheckSheet } from '../../src/components/workouts/FormCheckSheet';
import { VariantSheet } from '../../src/components/workouts/VariantSheet';
import { ReorderExercisesSheet } from '../../src/components/workouts/ReorderExercisesSheet';
import { ExercisePickerSheet } from '../../src/components/workouts/ExercisePickerSheet';
import { FinishWorkoutSheet, sorenessLabels } from '../../src/components/workouts/FinishWorkoutSheet';
import { WorkoutTimesSheet } from '../../src/components/workouts/WorkoutTimesSheet';
import { SessionRestSheet } from '../../src/components/workouts/SessionRestSheet';
import {
  getAssist,
  getClockMode,
  getEntryPlan,
  getSessionRests,
  NO_ENTRY_PLAN,
  setAssist,
  setClockMode,
  setEntryPlan,
  setSessionRests,
  type SessionRests,
  getSkippedSections,
  setSkippedSections,
} from '../../src/lib/training-prefs';
import { emomRestSeconds } from '../../src/lib/set-plans';
import { SectionSheet } from '../../src/components/workouts/SectionSheet';
import { CoachProposalSheet } from '../../src/components/workouts/CoachProposalSheet';
import { useSessionSections } from '../../src/hooks/useSessionSections';
import { RunningSession } from '../../src/components/workouts/running/RunningSession';
import { SupersetBlock } from '../../src/components/workouts/SupersetBlock';
import { SessionRecap } from '../../src/components/workouts/recap/SessionRecap';
import { SavedSupersetSheet } from '../../src/components/workouts/SavedSupersetSheet';
import { L } from '../../src/i18n';
import { useRestTimerStore } from '../../src/store/rest-timer.store';
import {
  aggregateHeartRate,
  readSessionHeartRate,
  readWatchSession,
  type SessionHeartRate,
} from '../../src/lib/health-connect';
import { isHealthSyncEnabled } from '../../src/offline/health-sync';
import { openWatchApp } from '../../src/lib/watch-app';
import type { RegisterFlush } from '../../src/components/workouts/SetRow';
import { trainingErrorMessage } from '../../src/components/workouts/trainingErrors';
import { useSessionClock } from '../../src/components/workouts/useSessionClock';
import { sessionNow, useSessionPauseStore } from '../../src/store/session-pause.store';
import { useKeyboardOverlap } from '../../src/components/ui/useKeyboardOverlap';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../src/theme/useTheme';
import { withSyncDot } from '../../src/components/ui/HeaderRight';
import { Icon } from '../../src/components/ui/Icon';

const KEEP_AWAKE_TAG = 'active-workout';
const NO_CHOICE: FieldChoice = { chosen: [], hidden: [] };

const clock = (value: Date | string) => {
  const date = new Date(value);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
};

const gapLabel = (seconds: number) => (seconds < 120 ? `${seconds} s` : `${Math.round(seconds / 60)} min`);

// Mel, 2026-09-28 — what the watch published during the session, to judge
// whether it is dense enough to weigh the session's calories.
function heartRateLabel(heartRate: SessionHeartRate | 'unreadable' | null, durationSec: number | null): string {
  if (heartRate === 'unreadable') return L().sport.session.hrUnreadable;
  if (heartRate === null) return L().sport.session.hrNone;
  const spacing = heartRate.medianGapSec !== null ? L().sport.session.hrSpacing(gapLabel(heartRate.medianGapSec)) : '';
  const hole = heartRate.maxGapSec !== null ? L().sport.session.hrHole(gapLabel(heartRate.maxGapSec)) : '';
  const coverage =
    durationSec && durationSec > 0
      ? L().sport.session.hrCoverage(Math.min(100, Math.round((heartRate.coveredSec / durationSec) * 100)))
      : '';
  const source = heartRate.sources.length > 0 ? ` · ${heartRate.sources.join(', ')}` : '';
  return `${L().sport.session.hr(heartRate.avgBpm, heartRate.maxBpm)} — ${L().sport.session.hrCount(heartRate.count)}${spacing}${hole}${coverage}${source}`;
}

// What a new set takes from another (the repo's rule, shared with the exercise sheet).
const valuesOf = trainingRepo.copySetValues;

// What "Superset avec…" would bring in: the next block's name(s), or null.
function nextBlockName(entries: WorkoutExercise[], entry: WorkoutExercise): string | null {
  const all = entryBlocks(entries);
  const index = all.findIndex((block) => block.some((other) => other.id === entry.id));
  const next = all[index + 1];
  // Story 30.2: a superset stays within one section.
  return next && sectionIdOf(next[0]!) === sectionIdOf(entry)
    ? next.map((other) => other.exercise.name).join(' + ')
    : null;
}

// Story 12.5 — Active Session (EXPERIENCE.md, DL-UX-15). Everything is local
// (training-repo.ts) and syncs later; the tree is re-read after each write.
// Story 30.1: a running session has its own view (RunningSession); this screen
// draws the session not started or being edited. Story 30.5: a finished one
// opens as its recap (SessionRecap).
export default function ActiveSessionScreen() {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ id: string | string[]; from?: string }>();
  // Same empty-array guard as people/[id].tsx.
  const id = (Array.isArray(params.id) ? params.id[0] : params.id) ?? '';
  const { data: tree, isLoading, isError, refetch } = useWorkoutTree(id);
  // Story 30.2: grouped by section, then in their order — everywhere below.
  const { sections, nameOf } = useSessionSections();
  const workout = useMemo(
    () => (tree ? { ...tree, exercises: orderBySection(tree.exercises, sections) } : tree),
    [tree, sections],
  );

  const running = workout ? isInProgress(workout) : false;
  // Created but not started (today's only: sessions logged afterwards on the
  // web have no times either).
  const notStarted = workout ? isNotStartedToday(workout, todayDateKey()) : false;
  const finished = workout ? !running && !notStarted : false;
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardOverlap();
  // Mel, 2026-11-30 — a session paused: its clock frozen.
  const pausedAt = useSessionPauseStore((state) => state.pausedAt[id]);
  const paused = running && pausedAt !== undefined;
  const now = sessionNow(paused ? pausedAt : undefined, useSessionClock(running && !paused));
  const [openIds, setOpenIds] = useState<Set<string> | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  // Mel, 2026-11-04 — a superset being saved, or the saved ones to bring in.
  const [savingSuperset, setSavingSuperset] = useState<WorkoutExercise[] | null>(null);
  const [importingSuperset, setImportingSuperset] = useState(false);
  // The superset the picked exercise joins (null: a plain exercise).
  const [pickerSuperset, setPickerSuperset] = useState<string | null>(null);
  // Story 30.2: the section the picked exercise goes in (null: the main one),
  // and the section sheet ('': all of them; null: closed).
  const [pickerSection, setPickerSection] = useState<string | null>(null);
  const [sectionTarget, setSectionTarget] = useState<string | null>(null);
  // Story 30.3: the coach's proposals.
  const [proposalsOpen, setProposalsOpen] = useState(false);
  const [menuEntryId, setMenuEntryId] = useState<string | null>(null);
  // Mel, 2026-10-23 — the exercise being explained to the coach.
  const [explainExerciseId, setExplainExerciseId] = useState<string | null>(null);
  // Mel, 2026-10-24 — the exercise whose set is filmed for the AI.
  const [filmEntryId, setFilmEntryId] = useState<string | null>(null);
  // Mel, 2026-10-23 — the set whose variant is being picked.
  const [variantSetId, setVariantSetId] = useState<string | null>(null);
  // Mel, 2026-10-10: the exercises dragged into a new order.
  const [reorderOpen, setReorderOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [timesOpen, setTimesOpen] = useState(false);
  const [transitionOpen, setTransitionOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  // Story 12.6: a finished session opens read-only (story 30.5: its recap);
  // "Modifier" switches this same screen to the editor.
  const [editing, setEditing] = useState(false);
  const readOnly = finished && !editing;
  // The recap's comparison view (« Voir l'évolution »).
  const [evolution, setEvolution] = useState(false);
  // Mel, 2026-11-11: this session's own rests (by its name).
  const sessionName = workout?.name ?? '';
  const { data: sessionRests = NO_SESSION_RESTS } = useQuery({
    queryKey: [...TRAINING_KEY, 'session-rests', sessionName],
    queryFn: () => getSessionRests(sessionName),
    enabled: sessionName !== '',
  });
  const transitionRest = sessionRests.transition;
  // In a store, not this screen's state: the rest survives leaving it.
  const restEndsAt = useRestTimerStore((state) => (state.workoutId === id ? state.endsAt : null));
  const rest = useRestTimerStore();
  const { data: heartRate } = useQuery({
    queryKey: ['health', 'session-heart-rate', id, workout?.startedAt, workout?.endedAt],
    queryFn: async () => {
      const read = await readSessionHeartRate(new Date(workout!.startedAt!), new Date(workout!.endedAt!));
      // null is "no reading", not "unreadable".
      return read === undefined ? ('unreadable' as const) : read;
    },
    enabled: finished && !!workout?.startedAt && !!workout?.endedAt,
  });
  // Mel, 2026-09-30 — the watch's own workout over the session, and Health
  // Connect's heart rate over their shared span (what the calories use when
  // the readings alone are too sparse).
  const { data: watchSession } = useQuery({
    queryKey: ['health', 'watch-session', id, workout?.startedAt, workout?.endedAt],
    queryFn: async () => {
      const start = new Date(workout!.startedAt!);
      const end = new Date(workout!.endedAt!);
      const watch = await readWatchSession(start, end);
      if (!watch) return null;
      const from = new Date(Math.max(start.getTime(), watch.start.getTime()));
      const to = new Date(Math.min(end.getTime(), watch.end.getTime()));
      // Strings, not Dates: the query cache is written to disk as JSON and
      // read back as is (a Date came back a string: 2026-10-01 crash).
      return {
        title: watch.title,
        start: watch.start.toISOString(),
        end: watch.end.toISOString(),
        heartRate: (await aggregateHeartRate(from, to)) ?? null,
      };
    },
    enabled: finished && !!workout?.startedAt && !!workout?.endedAt,
  });
  // Mi Fitness publishes the watch's session only once opened (finish() opens
  // it): read it again when the app comes back to the front.
  useEffect(() => {
    if (!finished) return undefined;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      for (const queryKey of [
        ['health', 'session-heart-rate', id],
        ['health', 'watch-session', id],
        [...TRAINING_KEY, 'kcal', id],
        [...TRAINING_KEY, 'recap', id],
      ]) {
        void queryClient.invalidateQueries({ queryKey });
      }
    });
    return () => subscription.remove();
  }, [finished, id, queryClient]);
  const [nameText, setNameText] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const actions = useRef<Promise<void>>(Promise.resolve());
  const flushers = useRef(new Map<string, () => Promise<boolean>>());
  const menuIndex = workout?.exercises.findIndex((entry) => entry.id === menuEntryId) ?? -1;
  const menuEntry = menuIndex >= 0 ? workout!.exercises[menuIndex]! : null;

  // Screen stays on for the whole session (DL-UX-15), not for a finished one.
  // One tag per session so another session's screen can't release it.
  useEffect(() => {
    if (!running) {
      return;
    }
    const tag = `${KEEP_AWAKE_TAG}-${id}`;
    void activateKeepAwakeAsync(tag).catch(() => undefined);
    return () => {
      void deactivateKeepAwake(tag).catch(() => undefined);
    };
  }, [running, id]);

  // Set rows register how to store what is typed in them; stable so they
  // don't re-register on every clock tick.
  const registerFlush = useCallback<RegisterFlush>((setId, flush) => {
    if (flush) {
      flushers.current.set(setId, flush);
    } else {
      flushers.current.delete(setId);
    }
  }, []);

  async function flushAll(): Promise<boolean> {
    const results = await Promise.all([...flushers.current.values()].map((flush) => flush()));
    return results.every(Boolean);
  }

  // First unfinished exercise open on entry [ASSUMPTION DL-UX-15]; nothing
  // opens or closes by itself afterwards.
  useEffect(() => {
    if (!workout || openIds !== null) {
      return;
    }
    const first = workout.exercises.find(
      (entry) => entry.sets.length === 0 || entry.sets.some((set) => set.completedAt === null),
    );
    // A superset opens whole.
    const opened = first?.supersetId
      ? workout.exercises.filter((entry) => entry.supersetId === first.supersetId)
      : first
        ? [first]
        : [];
    setOpenIds(new Set(opened.map((entry) => entry.id)));
  }, [workout, openIds]);

  const exercises = useMemo(() => workout?.exercises ?? [], [workout]);
  const previousQueries = useQueries({
    queries: exercises.map((entry) => ({
      queryKey: [...TRAINING_KEY, 'recent', entry.exercise.id, id, sectionMode(entry.section)],
      queryFn: () => trainingRepo.recentPerformances(entry.exercise.id, id, 2, sectionMode(entry.section)),
    })),
  });
  const previousByEntry = new Map(exercises.map((entry, index) => [entry.id, previousQueries[index]?.data?.[0] ?? []]));
  // A key of its own: the phone's saved cache still holds the old 'fields'
  // lists (before 2026-10-17), read as a choice they crashed the screen.
  const choiceQueries = useQueries({
    queries: exercises.map((entry) => ({
      queryKey: [...TRAINING_KEY, 'field-choice', entry.exercise.id],
      queryFn: () => getFieldChoice(entry.exercise.id),
    })),
  });
  const clockQueries = useQueries({
    queries: exercises.map((entry) => ({
      queryKey: [...TRAINING_KEY, 'clock', entry.exercise.id],
      queryFn: () => getClockMode(entry.exercise.id),
    })),
  });
  const assistQueries = useQueries({
    queries: exercises.map((entry) => ({
      queryKey: [...TRAINING_KEY, 'assist', entry.exercise.id],
      queryFn: () => getAssist(entry.exercise.id),
    })),
  });
  // Mel, 2026-12-03: each exercise's total aimed at and EMOM, this session.
  const planQueries = useQueries({
    queries: exercises.map((entry) => ({
      queryKey: [...TRAINING_KEY, 'entry-plan', entry.id],
      queryFn: () => getEntryPlan(entry.id),
    })),
  });
  const planByEntry = new Map(exercises.map((entry, index) => [entry.id, planQueries[index]?.data ?? NO_ENTRY_PLAN]));
  const assistByEntry = new Map(exercises.map((entry, index) => [entry.id, assistQueries[index]?.data ?? false]));
  const clockByEntry = new Map(exercises.map((entry, index) => [entry.id, clockQueries[index]?.data ?? 'stopwatch']));
  const choiceByEntry = new Map(exercises.map((entry, index) => [entry.id, choiceQueries[index]?.data ?? NO_CHOICE]));
  // Shown: the type's fields and the chosen ones, any holding a value now or
  // last time, less the ones Mel removed (lib/set-fields.ts).
  const fieldsByEntry = new Map(
    exercises.map((entry) => [
      entry.id,
      // Skill work: practice time, best hold, attempts, whatever the type.
      sectionMode(entry.section) === 'skill'
        ? [...SKILL_FIELDS]
        : shownSetFields(
            entry.exercise.trackingType,
            choiceByEntry.get(entry.id) ?? NO_CHOICE,
            entry.sets,
            previousByEntry.get(entry.id) ?? [],
          ),
    ]),
  );

  async function saveFieldChoice(entry: WorkoutExercise, field: SetField, show: boolean): Promise<void> {
    await setFieldChoice(
      entry.exercise.id,
      toggledChoice(entry.exercise.trackingType, choiceByEntry.get(entry.id) ?? NO_CHOICE, field, show),
    );
    await queryClient.invalidateQueries({ queryKey: [...TRAINING_KEY, 'field-choice', entry.exercise.id] });
  }

  // Mel, 2026-10-17 — any field can go (the load of a push-up), one stays.
  function toggleField(entry: WorkoutExercise, field: SetField): void {
    const shown = fieldsByEntry.get(entry.id) ?? [];
    if (!shown.includes(field)) {
      void saveFieldChoice(entry, field, true);
      return;
    }
    // The variant alone is no set: one number field always stays.
    if (field !== 'variant' && shown.filter((other) => other !== 'variant').length === 1) {
      Alert.alert(SET_FIELD_LABELS[field], L().sport.session.keepOneField);
      return;
    }
    if ((filledByEntry.get(entry.id) ?? []).includes(field)) {
      onFilledField(entry, field);
      return;
    }
    void saveFieldChoice(entry, field, false);
  }

  const filledByEntry = new Map(
    exercises.map((entry) => [entry.id, filledSetFields([...entry.sets, ...(previousByEntry.get(entry.id) ?? [])])]),
  );

  // Mel, 2026-09-29: a field holding values (seconds typed as reps…) — move
  // them to the other field in every session, or remove it (this session's
  // values cleared; the past sessions keep theirs).
  function onFilledField(entry: WorkoutExercise, field: SetField): void {
    const label = SET_FIELD_LABELS[field];
    const here = holdsField(entry.sets, field);
    const buttons: Array<{ text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }> = [
      { text: L().common.cancel, style: 'cancel' },
    ];
    if (field === 'reps' || field === 'duration') {
      const to = field === 'reps' ? 'duration' : 'reps';
      buttons.push({
        text: L().sport.session.moveTo(SET_FIELD_LABELS[to]),
        onPress: () =>
          void guarded(async () => {
            const moved = await trainingRepo.moveSetValues(
              entry.exercise.id,
              SET_FIELD_METRIC[field],
              SET_FIELD_METRIC[to],
            );
            Alert.alert(
              entry.exercise.name,
              moved > 0
                ? L().sport.session.moved(moved, label, SET_FIELD_LABELS[to])
                : L().sport.session.nothingToMove(SET_FIELD_LABELS[to]),
            );
          }),
      });
    }
    buttons.push({
      text: here ? L().sport.session.clearAndRemove : L().sport.session.removeField,
      style: 'destructive',
      onPress: () =>
        void guarded(async () => {
          if (here) {
            if (field === 'variant') await trainingRepo.clearSetVariants(entry.id);
            else await trainingRepo.clearSetValues(entry.id, SET_FIELD_METRIC[field]);
          }
          await saveFieldChoice(entry, field, false);
        }),
    });
    Alert.alert(
      label,
      [
        field === 'reps' || field === 'duration' ? L().sport.session.moveTouchesAll(entry.exercise.name) : '',
        here ? L().sport.session.removeClears : L().sport.session.pastKeep,
      ]
        .filter(Boolean)
        .join(' '),
      buttons,
    );
  }

  // Mel, 2026-10-06 — the AI coach (training/coach-ai.ts). Its own queries
  // are left out of the refresh that follows its writes.
  const refreshTraining = useCallback(
    () =>
      queryClient.invalidateQueries({
        queryKey: TRAINING_KEY,
        predicate: (query) => query.queryKey[1] !== 'coach-ai',
      }),
    [queryClient],
  );
  // The muscles of the exercises that have none yet (their mannequins).
  const missingMuscles = exercises
    .filter((entry) => !entry.exercise.muscles || entry.exercise.muscles.catalogId === undefined)
    .map((entry) => entry.exercise.id)
    .join(',');
  useQuery({
    queryKey: [...TRAINING_KEY, 'coach-ai', 'muscles', missingMuscles],
    queryFn: async () => {
      const saved = await classifyMuscles(exercises.map((entry) => entry.exercise));
      if (saved > 0) await refreshTraining();
      return saved;
    },
    enabled: missingMuscles !== '' && isDeviceOnline(),
    staleTime: Infinity,
  });
  // A finished session the coach couldn't read then (no network): now.
  const reviewDue =
    finished && !!workout?.endedAt && !workout.coachReview && Date.now() - Date.parse(workout.endedAt) < 7 * 86_400_000;
  useQuery({
    queryKey: [...TRAINING_KEY, 'coach-ai', 'review', id],
    queryFn: async () => {
      const done = await reviewWorkout(id);
      if (done) await refreshTraining();
      return done;
    },
    enabled: reviewDue && isDeviceOnline(),
    staleTime: Infinity,
  });
  // Mel, 2026-10-17 — a finished session's records (computed, offline).
  const { data: records = [] } = useQuery({
    queryKey: [...TRAINING_KEY, 'records', id, workout?.updatedAt],
    queryFn: () => sessionRecords(workout!),
    enabled: finished && !!workout,
  });
  // Mel, 2026-12-08 — a past session's approximate calories (offline).
  const { data: kcal } = useQuery({
    queryKey: [...TRAINING_KEY, 'kcal', id, workout?.updatedAt],
    queryFn: () => localSessionKcal(id),
    enabled: finished && !!workout,
  });
  // Before and during a session: the coach's word on the last one of the
  // same name ("Bas du corps"…).
  const { data: lastReview } = useQuery({
    queryKey: [...TRAINING_KEY, 'last-review', workout?.name, id],
    queryFn: async () => {
      const match = (await trainingRepo.listWorkouts()).find(
        (other) => other.id !== id && other.name === workout!.name && other.coachReview,
      );
      return match ? { review: match.coachReview!, date: match.date } : null;
    },
    enabled: !!workout && !finished,
  });

  // Story 30.2: the sections passed over, kept on the phone for this session.
  const { data: skipped } = useQuery({
    queryKey: [...TRAINING_KEY, 'skipped', id],
    queryFn: () => getSkippedSections(id),
  });
  function skipSection(sectionId: string, skip: boolean): void {
    const others = (skipped ?? []).filter((other) => other !== sectionId);
    const next = skip ? [...others, sectionId] : others;
    queryClient.setQueryData([...TRAINING_KEY, 'skipped', id], next);
    void setSkippedSections(id, next);
  }

  async function write(action: () => Promise<unknown>): Promise<void> {
    await action();
    await queryClient.invalidateQueries({ queryKey: TRAINING_KEY });
  }

  // For taps that aren't tied to a field (add/remove): queued one after the
  // other, never dropped.
  function guarded(action: () => Promise<unknown>): Promise<void> {
    const run = actions.current.then(async () => {
      try {
        await write(action);
        setActionError(null);
      } catch (err) {
        setActionError(trainingErrorMessage(err));
      }
    });
    actions.current = run;
    return run;
  }

  // Session ↔ progression round trips: going back to the screen we came
  // from instead of stacking another copy of it.
  function openProgress(exerciseId: string): void {
    if (params.from === `exercise:${exerciseId}`) {
      router.back();
    } else {
      router.push({ pathname: '/exercises/[id]', params: { id: exerciseId, from: `workout:${id}` } });
    }
  }

  function toggleOpen(entryId: string): void {
    setOpenIds((current) => {
      const next = new Set(current ?? []);
      if (next.has(entryId)) {
        next.delete(entryId);
      } else {
        next.add(entryId);
      }
      return next;
    });
  }

  async function addExercise(exerciseId: string): Promise<void> {
    setPickerOpen(false);
    const supersetId = pickerSuperset;
    setPickerSuperset(null);
    const section = supersetId
      ? (exercises.find((entry) => entry.supersetId === supersetId)?.section ?? null)
      : pickerSection;
    setPickerSection(null);
    await guarded(async () => {
      // Last time's first set, else the exercise's default sets, else one empty set.
      const entryId = await trainingRepo.addExerciseWithDefaults(id, exerciseId, { section, supersetId });
      setOpenIds((current) => new Set([...(current ?? []), entryId]));
    });
  }

  // "+ Série" copies the last set (DL-UX-15), or last time's matching set —
  // as typed: pending edits are stored first and the tree re-read.
  function addSet(entry: WorkoutExercise): void {
    const previous = previousByEntry.get(entry.id) ?? [];
    void guarded(async () => {
      await flushAll();
      const tree = await trainingRepo.getWorkoutTree(id);
      const sets = tree?.exercises.find((candidate) => candidate.id === entry.id)?.sets ?? entry.sets;
      const source = sets[sets.length - 1] ?? previous[sets.length];
      await trainingRepo.upsertSet(
        { workoutExerciseId: entry.id },
        source ? valuesOf(source, sectionMode(entry.section)) : {},
      );
    });
  }

  // Mel, 2026-10-06 — the rest starts on the tap, not once the set is
  // stored (the store can wait behind a sync); a refused check takes it back.
  async function toggleSet(
    entry: WorkoutExercise,
    set: WorkoutSet,
    completed: boolean,
    // The session as shown at the tap (checks not stored yet included).
    shown: WorkoutExercise[] = workout?.exercises ?? [],
  ): Promise<void> {
    // Story 30.2: no rest in a warm-up or stretches.
    if (sectionMode(entry.section) === 'list') {
      await trainingRepo.setCompleted(set.id, completed);
      void queryClient.invalidateQueries({ queryKey: TRAINING_KEY });
      return;
    }
    // Checking the exercise's last unchecked set: the rest between exercises.
    // In a superset (Mel, 2026-10-06): the whole superset's last one. Mel,
    // 2026-11-11 — « les exos dans les supersets ont 2 temps de repos, ça
    // porte à confusion », then « certains supersets doivent avoir un temps
    // de repos entre les exos »: a superset's own two rests, between its
    // exercises (by default straight on) and after each round (its last).
    const group = entry.supersetId ? shown.filter((other) => other.supersetId === entry.supersetId) : [entry];
    const blockDone = group.every((member) =>
      member.sets.every((other) => other.id === set.id || other.completedAt !== null),
    );
    const own =
      group.length > 1
        ? group[group.length - 1]!.id === entry.id
          ? supersetRests(group).round
          : supersetRests(group).between
        : entry.exercise.restSeconds;
    // Mel, 2026-12-03 — EMOM: the rest runs to the next top of the interval,
    // counted from the exercise's first set checked.
    const emom = planByEntry.get(entry.id)?.emomSec ?? null;
    const firstDone = entry.sets
      .filter((other) => other.id !== set.id && other.completedAt !== null)
      .map((other) => new Date(other.completedAt!).getTime())
      .sort((a, b) => a - b)[0];
    const seconds =
      emom !== null && !blockDone
        ? emomRestSeconds(firstDone ?? Date.now(), Date.now(), emom)
        : blockDone && transitionRest !== null
          ? transitionRest
          : own;
    if (!completed) {
      rest.clear(id);
    } else if (running && seconds !== null && seconds > 0) {
      rest.start(id, seconds);
    }
    try {
      await trainingRepo.setCompleted(set.id, completed);
    } catch (err) {
      if (completed) rest.clear(id);
      throw err;
    }
    void queryClient.invalidateQueries({ queryKey: TRAINING_KEY });
  }

  async function saveName(): Promise<void> {
    if (!workout || nameText === null || nameText.trim() === workout.name) {
      setNameText(null);
      setNameError(null);
      return;
    }
    try {
      await write(() => trainingRepo.updateWorkoutInfo(id, { name: nameText }));
      setNameText(null);
      setNameError(null);
    } catch (err) {
      setNameError(trainingErrorMessage(err));
    }
  }

  async function finish(input: { perceivedEffort: number | null; note: string | null }): Promise<void> {
    if (!(await flushAll())) {
      setFinishOpen(false);
      setActionError(L().sport.session.invalidFinish);
      return;
    }
    await saveName();
    // Finished during a pause: the pause left out first.
    await useSessionPauseStore.getState().resume(id);
    await write(() => trainingRepo.finishWorkout(id, { endedAt: new Date(), ...input }));
    // The AI coach reads the session in the background (Mel, 2026-10-06).
    void reviewWorkout(id).then((done) => {
      if (done) void refreshTraining();
    });
    // Story 30.5: the screen stays, and becomes the session's recap — not the
    // editor, nor an error left from the running view.
    setEditing(false);
    setEvolution(false);
    setActionError(null);
    setFinishOpen(false);
    rest.clear(id);
    // Mel, 2026-09-28 — Mi Fitness only hands the watch's session (heart rate)
    // to Health Connect when opened: open it right away (or the watch app
    // installed instead — Samsung Health, … see watch-app.ts).
    if (await isHealthSyncEnabled().catch(() => false)) {
      openWatchApp();
    }
  }

  function confirmDelete(): void {
    Alert.alert(L().sport.session.deleteTitle, L().sport.session.deleteBody, [
      { text: L().common.cancel, style: 'cancel' },
      {
        text: L().common.delete,
        style: 'destructive',
        onPress: () =>
          void guarded(async () => {
            rest.clear(id);
            await trainingRepo.deleteWorkout(id);
            router.back();
          }),
      },
    ]);
  }

  const elapsed = workout?.startedAt ? (now - Date.parse(workout.startedAt)) / 1000 : null;

  async function saveSet(set: WorkoutSet, values: SetValues): Promise<void> {
    await trainingRepo.upsertSet({ setId: set.id }, values);
    void queryClient.invalidateQueries({ queryKey: TRAINING_KEY });
  }

  // List mode: an exercise without any set is checked on one made for it.
  // Throws, for the running screen to undo its check.
  async function checkEmpty(entry: WorkoutExercise): Promise<void> {
    const setId = await trainingRepo.upsertSet({ workoutExerciseId: entry.id }, {});
    await trainingRepo.setCompleted(setId, true);
    void queryClient.invalidateQueries({ queryKey: TRAINING_KEY });
  }

  // An item's duration, for its sets left to do (all of them once done).
  async function setDuration(entry: WorkoutExercise, seconds: number | null): Promise<void> {
    await guarded(async () => {
      const left = entry.sets.filter((set) => set.completedAt === null);
      if (entry.sets.length === 0) {
        await trainingRepo.upsertSet({ workoutExerciseId: entry.id }, { durationSec: seconds });
      }
      for (const set of left.length > 0 ? left : entry.sets) {
        await trainingRepo.upsertSet({ setId: set.id }, { durationSec: seconds });
      }
    });
  }

  // A section's heading above its first exercise, once there is more than the
  // main one; touching it opens its options.
  const sectioned = exercises.some((entry) => sectionIdOf(entry) !== 'main');
  function sectionHeading(block: WorkoutExercise[], previous: WorkoutExercise[] | undefined) {
    const sectionId = sectionIdOf(block[0]!);
    if (!sectioned || (previous && sectionIdOf(previous[0]!) === sectionId)) return null;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={L().sport.sections.options(nameOf(sectionId))}
        style={styles.sectionHeading}
        onPress={() => setSectionTarget(sectionId)}
      >
        <Text style={[styles.sectionName, { color: theme.colors.inkSecondary }]}>
          {nameOf(sectionId).toUpperCase()}
        </Text>
        <Text style={[styles.sectionName, { color: theme.colors.inkSecondary }]}>⋯</Text>
      </Pressable>
    );
  }

  const dismissAdvice = (entry: WorkoutExercise) => void dismissCoach(entry.exercise).then(refreshTraining);

  function addToSuperset(supersetId: string): void {
    setPickerSuperset(supersetId);
    setPickerOpen(true);
  }

  const sessionRestsLabel = L().sport.session.sessionRests(
    transitionRest !== null ? formatRest(transitionRest) : L().sport.rest.perExercise,
  );

  const lastReviewCard =
    !finished && workout && lastReview ? (
      <CoachReviewCard
        review={lastReview.review}
        sessionName={workout.name}
        adjustWorkoutId={id}
        from={formatShortDate(lastReview.date, todayDateKey())}
      />
    ) : null;

  // The watch's lines under a finished session.
  const watchDetails: string[] = [];
  if (finished && workout) {
    // Mel, 2026-10-06: no raw reading but the watch's session has its heart
    // rate — "aucune mesure" just above it contradicted it.
    if (heartRate !== undefined && !(heartRate === null && watchSession?.heartRate)) {
      watchDetails.push(heartRateLabel(heartRate, sessionDurationSeconds(workout)));
    }
    if (watchSession) {
      const line = L().sport.session.watchSession(
        watchSession.title || null,
        clock(watchSession.start),
        clock(watchSession.end),
      );
      watchDetails.push(
        watchSession.heartRate
          ? `${line} · ${L().sport.session.hr(watchSession.heartRate.avgBpm, watchSession.heartRate.maxBpm)}`
          : line,
      );
    }
  }
  const bpm =
    (heartRate && heartRate !== 'unreadable' ? heartRate.avgBpm : null) ??
    watchSession?.heartRate?.avgBpm ??
    workout?.avgHeartRate ??
    null;
  const comparing = readOnly && evolution;

  return (
    <>
      <Stack.Screen
        options={{
          title: comparing ? L().sport.recap.evolution : (workout?.name ?? L().sport.session.title),
          // The comparison is left by « Revenir » (or Android back), to the recap.
          headerBackVisible: !comparing,
          // The running view draws its own top (elapsed time, pause, finish).
          headerShown: !running,
          headerRight: withSyncDot(
            comparing
              ? () => (
                  <Pressable accessibilityRole="button" style={styles.headerButton} onPress={() => setEvolution(false)}>
                    <Text style={[styles.headerButtonText, { color: theme.colors.accentText }]}>
                      {L().sport.recap.back}
                    </Text>
                  </Pressable>
                )
              : notStarted
                ? () => (
                    <Pressable
                      accessibilityRole="button"
                      style={styles.headerButton}
                      onPress={() => void guarded(() => trainingRepo.startWorkout(id))}
                    >
                      <Text style={[styles.headerButtonText, { color: theme.colors.accentText }]}>
                        {L().sport.session.start}
                      </Text>
                    </Pressable>
                  )
                : finished
                  ? () => (
                      <Pressable
                        accessibilityRole="button"
                        style={styles.headerButton}
                        onPress={() => {
                          if (readOnly) {
                            setEditing(true);
                          } else {
                            Keyboard.dismiss();
                            void flushAll().then(
                              (ok) => {
                                if (ok) {
                                  setActionError(null);
                                  setEditing(false);
                                } else {
                                  setActionError(L().sport.session.invalidValidate);
                                }
                              },
                              (err: unknown) => setActionError(trainingErrorMessage(err)),
                            );
                          }
                        }}
                      >
                        <Text style={[styles.headerButtonText, { color: theme.colors.accentText }]}>
                          {readOnly ? L().sport.session.edit : L().sport.session.ok}
                        </Text>
                      </Pressable>
                    )
                  : undefined,
          ),
        }}
      />
      {running && workout ? (
        <RunningSession
          workout={workout}
          elapsedSeconds={elapsed}
          paused={paused}
          previousByEntry={previousByEntry}
          fieldsByEntry={fieldsByEntry}
          assistByEntry={assistByEntry}
          clockByEntry={clockByEntry}
          planByEntry={planByEntry}
          supersetRests={supersetRests}
          rest={{ endsAt: restEndsAt, lengthMs: rest.lengthMs, add: rest.add, skip: () => rest.clear(id) }}
          error={actionError}
          plan={{
            name: nameText ?? workout.name,
            nameError,
            onChangeName: setNameText,
            onSaveName: () => void saveName(),
            onEditTimes: () => {
              Keyboard.dismiss();
              setTimesOpen(true);
            },
            onAddExercise: () => setPickerOpen(true),
            onImportSuperset: () => setImportingSuperset(true),
            onReorder: () => setReorderOpen(true),
            onSections: (sectionId) => {
              Keyboard.dismiss();
              setSectionTarget(sectionId);
            },
            onProposals: () => {
              Keyboard.dismiss();
              setProposalsOpen(true);
            },
            sessionRests: sessionRestsLabel,
            onSessionRests: () => setTransitionOpen(true),
            onDelete: confirmDelete,
            review: lastReviewCard,
          }}
          onBack={() => router.back()}
          onTogglePause={() =>
            void (paused
              ? useSessionPauseStore
                  .getState()
                  .resume(id)
                  .then(() => refreshTraining())
              : useSessionPauseStore.getState().pause(id))
          }
          onFinish={() => setFinishOpen(true)}
          onSaveSet={saveSet}
          onToggleSet={toggleSet}
          onAddSet={addSet}
          onPickVariant={(set) => setVariantSetId(set.id)}
          onOpenMenu={(entry) => {
            Keyboard.dismiss();
            setMenuEntryId(entry.id);
          }}
          onOpenProgress={openProgress}
          onExplainCoach={setExplainExerciseId}
          onDismissCoach={dismissAdvice}
          onSaveSuperset={setSavingSuperset}
          onAddToSuperset={addToSuperset}
          registerFlush={registerFlush}
          skipped={skipped}
          sectionName={nameOf}
          onSkip={skipSection}
          onCheckEmpty={checkEmpty}
          onSetDuration={setDuration}
        />
      ) : readOnly && workout ? (
        <SessionRecap
          workout={workout}
          records={records}
          kcal={kcal ?? null}
          bpm={bpm}
          details={watchDetails}
          error={actionError}
          evolution={evolution}
          sectionName={nameOf}
          onEvolution={setEvolution}
          onEditInfo={() => setInfoOpen(true)}
          onDelete={confirmDelete}
          onClose={() => router.back()}
          onOpenProgress={openProgress}
          onSaveSuperset={setSavingSuperset}
        />
      ) : (
        <View
          ref={keyboard.ref}
          style={[styles.flex, { paddingBottom: keyboard.overlap > 0 ? keyboard.overlap : insets.bottom }]}
        >
          <ScrollView
            ref={keyboard.scrollRef}
            onScroll={keyboard.onScroll}
            scrollEventThrottle={16}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
          >
            {isLoading ? (
              <SkeletonRow />
            ) : isError ? (
              <Text
                accessibilityRole="button"
                style={[styles.message, { color: theme.colors.inkSecondary }]}
                onPress={() => void refetch()}
              >
                {L().sport.session.loadError}
              </Text>
            ) : !workout ? (
              <Text style={[styles.message, { color: theme.colors.inkSecondary }]}>{L().sport.session.notFound}</Text>
            ) : (
              <>
                <View style={styles.top}>
                  <TextField
                    accessibilityLabel={L().sport.session.name}
                    onFocus={keyboard.reveal}
                    value={nameText ?? workout.name}
                    onChangeText={setNameText}
                    onBlur={() => void saveName()}
                    returnKeyType="done"
                    maxLength={100}
                    style={[styles.name, { color: theme.colors.inkPrimary }]}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={L().sport.session.editTimes}
                    style={styles.metaButton}
                    onPress={() => {
                      Keyboard.dismiss();
                      setTimesOpen(true);
                    }}
                  >
                    <View style={styles.inlineRow}>
                      <Text style={[styles.meta, styles.shrink, { color: theme.colors.inkSecondary }]}>
                        {formatShortDate(workout.date, todayDateKey())}
                        {sessionDurationSeconds(workout) !== null
                          ? ` · ${formatElapsed(sessionDurationSeconds(workout)!)}`
                          : ''}
                      </Text>
                      <Icon name="edit" size={14} />
                    </View>
                  </Pressable>
                  {finished && kcal ? (
                    <Text style={[styles.meta, { color: theme.colors.inkPrimary }]}>
                      {L().sport.session.kcal(kcal)}
                    </Text>
                  ) : null}
                  {/* Annotating a session (effort, soreness the day after). */}
                  {!notStarted ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={L().sport.session.infoLabel}
                      style={styles.metaButton}
                      onPress={() => setInfoOpen(true)}
                    >
                      <View style={styles.inlineRow}>
                        <Text
                          style={[styles.meta, styles.shrink, { color: theme.colors.inkSecondary }]}
                          numberOfLines={2}
                        >
                          {workout.perceivedEffort !== null ? (
                            <Text style={{ color: theme.colors[effortTone(workout.perceivedEffort)!] }}>● </Text>
                          ) : null}
                          {workout.perceivedEffort !== null ? L().sport.session.effort(workout.perceivedEffort) : ''}
                          {workout.perceivedEffort !== null && workout.note ? ' · ' : ''}
                          {workout.note ?? ''}
                          {workout.soreness !== null && workout.soreness !== undefined
                            ? `${workout.perceivedEffort !== null || workout.note ? ' · ' : ''}${L().sport.session.soreness(sorenessLabels()[workout.soreness]!.toLowerCase())}${workout.sorenessNote ? ` (${workout.sorenessNote})` : ''}`
                            : ''}
                          {workout.perceivedEffort === null && !workout.note && workout.soreness === null
                            ? L().sport.session.addInfo
                            : ''}
                        </Text>
                        <Icon name="edit" size={14} />
                      </View>
                    </Pressable>
                  ) : null}
                  {watchDetails.map((line) => (
                    <Text key={line} style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                      {line}
                    </Text>
                  ))}
                  {nameError ? (
                    <Text accessibilityLiveRegion="polite" style={[styles.error, { color: theme.colors.danger }]}>
                      {nameError}
                    </Text>
                  ) : null}
                </View>

                {finished ? <RecordsCard records={records} /> : null}
                {finished && workout.coachReview ? (
                  <CoachReviewCard review={workout.coachReview} sessionName={workout.name} />
                ) : (
                  lastReviewCard
                )}

                {entryBlocks(workout.exercises).map((block, blockIndex, all) => {
                  const rows = block.map((entry) => (
                    <ExerciseRow
                      key={entry.id}
                      entry={entry}
                      previous={previousByEntry.get(entry.id) ?? []}
                      onDismissCoach={() => dismissAdvice(entry)}
                      onExplainCoach={() => setExplainExerciseId(entry.exercise.id)}
                      onPickVariant={(set) => setVariantSetId(set.id)}
                      fields={fieldsByEntry.get(entry.id) ?? []}
                      clockMode={clockByEntry.get(entry.id)}
                      assist={assistByEntry.get(entry.id)}
                      plan={planByEntry.get(entry.id)}
                      open={openIds?.has(entry.id) ?? false}
                      onToggleOpen={() => toggleOpen(entry.id)}
                      onOpenMenu={() => setMenuEntryId(entry.id)}
                      onOpenProgress={() => openProgress(entry.exercise.id)}
                      onAddSet={() => addSet(entry)}
                      onSaveSet={saveSet}
                      onToggleSet={(set, completed) => toggleSet(entry, set, completed)}
                      registerFlush={registerFlush}
                      onFieldFocus={keyboard.reveal}
                    />
                  ));
                  return (
                    <Fragment key={block[0]!.supersetId ?? block[0]!.id}>
                      {sectionHeading(block, all[blockIndex - 1])}
                      {block.length > 1 ? (
                        <SupersetBlock
                          key={block[0]!.supersetId!}
                          entries={block}
                          onSave={() => setSavingSuperset(block)}
                          onAddExercise={() => addToSuperset(block[0]!.supersetId!)}
                        >
                          {rows}
                        </SupersetBlock>
                      ) : (
                        rows
                      )}
                    </Fragment>
                  );
                })}

                {actionError ? (
                  <Text accessibilityLiveRegion="polite" style={[styles.error, { color: theme.colors.danger }]}>
                    {actionError}
                  </Text>
                ) : null}

                <Pressable accessibilityRole="button" style={styles.addExercise} onPress={() => setPickerOpen(true)}>
                  <Text style={[styles.addExerciseText, { color: theme.colors.accentText }]}>
                    {L().sport.session.addExercise}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  style={styles.addExercise}
                  onPress={() => setImportingSuperset(true)}
                >
                  <Text style={[styles.addExerciseText, { color: theme.colors.accentText }]}>
                    {L().sport.savedSupersets.add}
                  </Text>
                </Pressable>
                <Pressable accessibilityRole="button" style={styles.addExercise} onPress={() => setSectionTarget('')}>
                  <Text style={[styles.addExerciseText, { color: theme.colors.accentText }]}>
                    {L().sport.sections.open}
                  </Text>
                </Pressable>
                {notStarted ? (
                  <Pressable
                    accessibilityRole="button"
                    style={styles.addExercise}
                    onPress={() => {
                      Keyboard.dismiss();
                      setProposalsOpen(true);
                    }}
                  >
                    <Text style={[styles.addExerciseText, { color: theme.colors.accentText }]}>
                      {L().sport.proposals.open}
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  style={styles.addExercise}
                  onPress={() => setTransitionOpen(true)}
                >
                  <View style={styles.inlineRow}>
                    <Text style={[styles.meta, styles.shrink, { color: theme.colors.inkSecondary }]}>
                      {sessionRestsLabel}
                    </Text>
                    <Icon name="edit" size={14} />
                  </View>
                </Pressable>
                <Pressable accessibilityRole="button" style={styles.addExercise} onPress={confirmDelete}>
                  <Text style={[styles.addExerciseText, { color: theme.colors.danger }]}>
                    {L().sport.session.delete}
                  </Text>
                </Pressable>
              </>
            )}
          </ScrollView>
        </View>
      )}

      <ExercisePickerSheet
        open={pickerOpen}
        workoutId={id}
        onClose={() => {
          setPickerOpen(false);
          setPickerSuperset(null);
          setPickerSection(null);
        }}
        onPick={(exerciseId) => void addExercise(exerciseId)}
      />
      <SavedSupersetSheet
        saving={savingSuperset}
        importing={importingSuperset}
        onClose={() => {
          setSavingSuperset(null);
          setImportingSuperset(false);
        }}
        onImport={(saved) => {
          setImportingSuperset(false);
          let count = -1;
          void guarded(async () => {
            count = await trainingRepo.addSavedSuperset(id, saved);
          }).then(() => {
            // After guarded, which clears the error line on success.
            if (count === 0) setActionError(L().sport.savedSupersets.missing);
            return refreshTraining();
          });
        }}
      />
      <SectionSheet
        target={sectionTarget}
        entries={exercises}
        skipped={skipped ?? []}
        canSkip={running}
        onTarget={setSectionTarget}
        onClose={() => setSectionTarget(null)}
        onAddExercise={(sectionId) => {
          setSectionTarget(null);
          setPickerSection(storedSection(sectionId));
          setPickerOpen(true);
        }}
        onImportBlock={(block) => {
          setSectionTarget(null);
          let count = -1;
          void guarded(async () => {
            count = await trainingRepo.addSavedBlock(id, block);
          }).then(() => {
            // After guarded, which clears the error line on success.
            if (count === 0) setActionError(L().sport.savedSupersets.missing);
            return refreshTraining();
          });
        }}
        onSkip={(sectionId, skip) => {
          setSectionTarget(null);
          skipSection(sectionId, skip);
        }}
      />
      <CoachProposalSheet
        open={proposalsOpen}
        workoutId={id}
        onClose={() => setProposalsOpen(false)}
        // Asked for: a section passed over comes back.
        onAdded={(section) => {
          if (skipped?.includes(section)) skipSection(section, false);
        }}
      />
      <ReorderExercisesSheet
        open={reorderOpen}
        entries={exercises}
        sections={sections}
        onArrange={(rows) =>
          void guarded(() =>
            trainingRepo.arrangeExercises(
              id,
              rows.map((row) => ({ id: row.id, linked: row.linked })),
            ),
          )
        }
        onClose={() => setReorderOpen(false)}
      />
      <VariantSheet
        open={variantSetId !== null}
        current={
          workout?.exercises.flatMap((entry) => entry.sets).find((set) => set.id === variantSetId)?.variant ?? null
        }
        onClose={() => setVariantSetId(null)}
        onPick={(variant) => {
          const setId = variantSetId;
          setVariantSetId(null);
          if (setId) void guarded(() => trainingRepo.setSetVariant(setId, variant)).then(refreshTraining);
        }}
      />
      <CoachNoteSheet
        exercise={workout?.exercises.find((entry) => entry.exercise.id === explainExerciseId)?.exercise ?? null}
        onClose={() => setExplainExerciseId(null)}
        onSave={async (note) => {
          if (explainExerciseId) {
            const exerciseId = explainExerciseId;
            await guarded(() => trainingRepo.addExerciseCoachNote(exerciseId, note)).then(refreshTraining);
          }
        }}
        onRemove={async (at) => {
          if (explainExerciseId) {
            const exerciseId = explainExerciseId;
            await guarded(() => trainingRepo.removeExerciseCoachNote(exerciseId, at)).then(refreshTraining);
          }
        }}
      />
      <FormCheckSheet
        entry={workout?.exercises.find((entry) => entry.id === filmEntryId) ?? null}
        onClose={() => setFilmEntryId(null)}
      />
      <ExerciseMenuSheet
        entry={menuEntry}
        // Story 30.1: the running view shows them here only.
        showMuscles={running}
        canReorder={exercises.length > 1}
        onExplainCoach={() => {
          const entry = menuEntry;
          setMenuEntryId(null);
          if (entry) setExplainExerciseId(entry.exercise.id);
        }}
        onFilmSet={() => {
          const entry = menuEntry;
          setMenuEntryId(null);
          if (entry) setFilmEntryId(entry.id);
        }}
        onReorder={() => {
          setMenuEntryId(null);
          setReorderOpen(true);
        }}
        fields={menuEntry ? (fieldsByEntry.get(menuEntry.id) ?? []) : []}
        onToggleField={(field) => {
          if (menuEntry) {
            toggleField(menuEntry, field);
          }
        }}
        onClose={() => setMenuEntryId(null)}
        onSetRest={(seconds) => {
          const entry = menuEntry;
          setMenuEntryId(null);
          if (entry) {
            void guarded(() => trainingRepo.setExerciseRest(entry.exercise.id, seconds));
          }
        }}
        // Mel, 2026-10-17: wherever the time is shown (a hold added to a reps exercise too).
        clockMode={
          menuEntry && (fieldsByEntry.get(menuEntry.id) ?? []).includes('duration')
            ? (clockByEntry.get(menuEntry.id) ?? 'stopwatch')
            : null
        }
        onClockMode={(mode) => {
          if (menuEntry) {
            const exerciseId = menuEntry.exercise.id;
            void setClockMode(exerciseId, mode).then(() =>
              queryClient.invalidateQueries({ queryKey: [...TRAINING_KEY, 'clock', exerciseId] }),
            );
          }
        }}
        assist={
          menuEntry &&
          (fieldsByEntry.get(menuEntry.id) ?? []).includes('load') &&
          (menuEntry.exercise.trackingType === 'BODYWEIGHT_REPS' || menuEntry.exercise.trackingType === 'DURATION')
            ? (assistByEntry.get(menuEntry.id) ?? false)
            : null
        }
        onAssist={(assist) => {
          if (menuEntry) {
            const exerciseId = menuEntry.exercise.id;
            void setAssist(exerciseId, assist).then(() =>
              queryClient.invalidateQueries({ queryKey: [...TRAINING_KEY, 'assist', exerciseId] }),
            );
          }
        }}
        superset={
          menuEntry
            ? {
                inOne: !!menuEntry.supersetId,
                rests: menuEntry.supersetId
                  ? supersetRests(exercises.filter((entry) => entry.supersetId === menuEntry.supersetId))
                  : null,
                next: nextBlockName(exercises, menuEntry),
              }
            : null
        }
        onSupersetRest={(kind, seconds) => {
          const entry = menuEntry;
          const group = entry?.supersetId;
          if (entry && group) {
            const members = exercises.filter((other) => other.supersetId === group);
            const stored = trainingRepo.supersetRestsOf(members);
            void guarded(() => trainingRepo.setSupersetRests(id, group, { ...stored, [kind]: seconds ?? 0 }));
          }
        }}
        onJoinNext={() => {
          const entry = menuEntry;
          setMenuEntryId(null);
          if (entry) {
            void guarded(async () => {
              await trainingRepo.joinNextIntoSuperset(entry.id);
              // The new superset opens whole.
              const tree = await trainingRepo.getWorkoutTree(id);
              const group = tree?.exercises.find((other) => other.id === entry.id)?.supersetId;
              const members = tree?.exercises.filter((other) => group && other.supersetId === group) ?? [];
              setOpenIds((current) => new Set([...(current ?? []), ...members.map((other) => other.id)]));
            });
          }
        }}
        onLeaveSuperset={() => {
          const entry = menuEntry;
          setMenuEntryId(null);
          if (entry) {
            void guarded(() => trainingRepo.leaveSuperset(entry.id));
          }
        }}
        onRemoveLastSet={() => {
          const last = menuEntry?.sets[menuEntry.sets.length - 1];
          setMenuEntryId(null);
          if (last) {
            void guarded(() => trainingRepo.deleteSet(last.id));
          }
        }}
        onRemoveExercise={() => {
          const entry = menuEntry;
          setMenuEntryId(null);
          if (entry) {
            void guarded(() => trainingRepo.removeExercise(entry.id));
          }
        }}
        onPlanSets={(sets, totalReps) => {
          const entry = menuEntry;
          setMenuEntryId(null);
          if (entry) {
            void guarded(async () => {
              await flushAll();
              await trainingRepo.replaceOpenSets(entry.id, sets);
              await setEntryPlan(entry.id, { totalReps });
              await queryClient.invalidateQueries({ queryKey: [...TRAINING_KEY, 'entry-plan', entry.id] });
              setOpenIds((current) => new Set([...(current ?? []), entry.id]));
            });
          }
        }}
        sections={{
          current: menuEntry ? sectionIdOf(menuEntry) : 'main',
          options: sections.map((section) => ({ id: section.id, name: nameOf(section.id) })),
        }}
        onSection={(sectionId) => {
          const entry = menuEntry;
          setMenuEntryId(null);
          if (entry) void guarded(() => trainingRepo.setEntrySection(entry.id, sectionId));
        }}
        emomSec={menuEntry ? (planByEntry.get(menuEntry.id)?.emomSec ?? null) : null}
        onEmom={(seconds) => {
          if (menuEntry) {
            const entryId = menuEntry.id;
            void setEntryPlan(entryId, { emomSec: seconds }).then(() =>
              queryClient.invalidateQueries({ queryKey: [...TRAINING_KEY, 'entry-plan', entryId] }),
            );
          }
        }}
      />
      {workout ? (
        <WorkoutTimesSheet
          workout={workout}
          open={timesOpen}
          onClose={() => setTimesOpen(false)}
          onSave={async (times) => {
            await write(() => trainingRepo.updateWorkoutTimes(id, times));
            setTimesOpen(false);
            if (times.endedAt) {
              rest.clear(id);
            }
          }}
        />
      ) : null}
      <FinishWorkoutSheet
        open={infoOpen}
        mode="edit"
        initialEffort={workout?.perceivedEffort ?? null}
        initialNote={workout?.note ?? null}
        initialSoreness={workout?.soreness ?? null}
        initialSorenessNote={workout?.sorenessNote ?? null}
        elapsedSeconds={null}
        onClose={() => setInfoOpen(false)}
        onSave={async (input) => {
          await write(() => trainingRepo.updateWorkoutInfo(id, input));
          setInfoOpen(false);
        }}
      />
      <SessionRestSheet
        open={transitionOpen}
        name={sessionName}
        current={sessionRests}
        onClose={() => setTransitionOpen(false)}
        onChoose={(rests) => {
          void guarded(async () => {
            await setSessionRests(sessionName, rests);
            await queryClient.invalidateQueries({ queryKey: [...TRAINING_KEY, 'session-rests', sessionName] });
          });
        }}
      />
      <FinishWorkoutSheet
        open={finishOpen}
        elapsedSeconds={elapsed}
        onClose={() => setFinishOpen(false)}
        onSave={finish}
      />
    </>
  );
}

const NO_SESSION_RESTS: SessionRests = { transition: null };

// A superset's two rests (set in its ⋯ menu): between its exercises (none
// unless set), after each round (else the session's between sets, else its
// last exercise's own).
function supersetRests(group: WorkoutExercise[]): { between: number; round: number | null } {
  const own = trainingRepo.supersetRestsOf(group);
  return {
    between: own.between ?? 0,
    round: own.round ?? group.at(-1)?.exercise.restSeconds ?? null,
  };
}

const formatRest = (seconds: number): string =>
  seconds === 0 ? L().sport.rest.noneShort : formatDurationInput(seconds);

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    paddingVertical: 12,
    paddingBottom: 48,
  },
  top: {
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  name: {
    fontSize: 20,
    fontWeight: '600',
    paddingVertical: 4,
  },
  metaButton: {
    minHeight: 48,
    justifyContent: 'center',
  },
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  shrink: {
    flexShrink: 1,
  },
  meta: {
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  message: {
    fontSize: 15,
    padding: 24,
  },
  error: {
    fontSize: 13,
    marginHorizontal: 16,
    marginBottom: 8,
  },
  sectionHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 40,
    paddingHorizontal: 16,
  },
  sectionName: { fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  addExercise: {
    minHeight: 52,
    marginHorizontal: 16,
    justifyContent: 'center',
  },
  addExerciseText: {
    fontSize: 16,
    fontWeight: '600',
  },
  headerButton: {
    minHeight: 48,
    minWidth: 48,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  headerButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
});
