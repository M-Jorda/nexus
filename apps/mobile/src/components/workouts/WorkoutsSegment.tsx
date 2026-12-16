import { useEffect, useRef, useState } from 'react';
import { TrainingProfileLink } from './TrainingProfileLink';
import { mergeSameDaySessions } from '../../offline/training-repo';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useOutings } from '../../hooks/useOutings';
import { OUTING_LABEL, formatDuration, formatKm, outingSeconds, outingWhen } from '../../lib/outings';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { excludedFromProgress, type WatchSession, type WorkoutLog } from '@nexus/types';
import {
  TRAINING_KEY,
  refreshTraining,
  useFinishWorkout,
  useStartWorkout,
  useWorkoutsList,
  type StartWorkoutInput,
} from '../../hooks/useTraining';
import {
  effortTone,
  formatElapsed,
  groupByWeek,
  isFinished,
  isInProgress,
  sessionDurationSeconds,
  weekStartKey,
  workoutRowMeta,
} from '../../lib/training-format';
import { todayDateKey } from '../../lib/format';
import { EntryRow } from '../ui/EntryRow';
import { SkeletonRow } from '../ui/SkeletonRow';
import { StartWorkoutSheet } from './StartWorkoutSheet';
import { PlannedSessionSheet } from './PlannedSessionSheet';
import { ArrangeableStack } from '../ui/ArrangeableStack';
import { useTheme } from '../../theme/useTheme';
import { SessionProgressCard } from '../sport/SessionProgressCard';
import { MuscleWeekCard } from '../sport/MuscleWeekCard';
import { FormeCard } from '../sport/FormeCard';
import { usePlannedSessions } from '../../hooks/usePlannedSessions';
import { Icon } from '../ui/Icon';
import { sessionVolume } from '../../lib/session-progress';
import { formatNumber } from '../../lib/display';
import { L } from '../../i18n';
import { toUnit, weightUnit } from '../../lib/units';
import { sessionNow, useSessionPauseStore } from '../../store/session-pause.store';

// Re-render the banner's running duration once a minute.
function useMinuteTick(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) {
      return;
    }
    // Resync on activation: `now` may date from mount, before the session began.
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

// Story 12.4 — Santé Hub "Entraînement" segment (DL-UX-16): sessions grouped
// by week, an in-progress banner, and the start sheet. Local-first: reads
// the WatermelonDB mirror, works offline.
type SessionEntry =
  | { kind: 'workout'; workout: WorkoutLog; date: string; at: number }
  | { kind: 'outing'; outing: WatchSession; date: string; at: number };

const workoutsOf = (entries: SessionEntry[]): WorkoutLog[] =>
  entries.flatMap((entry) => (entry.kind === 'workout' ? [entry.workout] : []));

export function WorkoutsSegment() {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: workouts, isLoading, isError, refetch } = useWorkoutsList();
  const startWorkout = useStartWorkout();
  const finishWorkout = useFinishWorkout();
  // Synchronous in-flight lock: `isPending` is only as fresh as the last
  // render, so two quick taps would both pass it and create two sessions.
  const startingRef = useRef(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  // Mel, 2026-10-06: the coach's proposed session.
  const [planOpen, setPlanOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // Mel, 2026-10-12: a week folds to one line — this week open, the others
  // folded; a tap flips one.
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(() => new Set());
  const flip = (key: string) =>
    setFlipped((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const all = workouts ?? [];
  // Normally at most one, but another device or the web can leave several
  // unfinished: each gets its own banner so none becomes unreachable.
  const running = all.filter(isInProgress);
  const inProgress = running[0] ?? null;
  const finished = all.filter(isFinished);
  const now = useMinuteTick(running.length > 0);
  const pausedAt = useSessionPauseStore((state) => state.pausedAt);
  const today = todayDateKey();
  // Mel, 2026-11-02 — « recommencer une séance précédente » in one tap: today's
  // planned sessions, ready to go.
  const planned = usePlannedSessions(today, today);
  const todays = planned.sessions.filter((session) => session.status === 'today');

  const outings = useOutings().data ?? [];
  const entries: SessionEntry[] = [
    ...finished.map(
      (workout): SessionEntry => ({
        kind: 'workout',
        workout,
        date: workout.date,
        at: workout.startedAt ? Date.parse(workout.startedAt) : 0,
      }),
    ),
    ...outings.map(
      (outing): SessionEntry => ({
        kind: 'outing',
        outing,
        date: outing.date,
        at: Date.parse(outing.startAt),
      }),
    ),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at);

  // Mel, 2026-11-02: same name, same day → one session (training-repo.ts).
  useEffect(() => {
    void mergeSameDaySessions()
      .then((merged) => {
        if (merged > 0) void queryClient.invalidateQueries({ queryKey: TRAINING_KEY });
      })
      .catch((err: unknown) => console.error('Merge sessions failed', err));
  }, [finished.length, queryClient]);

  function open(workoutId: string): void {
    router.push(`/workouts/${workoutId}`);
  }

  // "Refaire" on a past session: straight to a pre-filled copy, unless a
  // session is still running — then the start sheet lets Mel resume or
  // finish it first (same guard as the sheet's own repeat).
  function redo(fromWorkoutId: string): void {
    if (inProgress) {
      setSheetOpen(true);
      return;
    }
    void start({ kind: 'repeat', fromWorkoutId });
  }

  async function start(input: StartWorkoutInput): Promise<void> {
    if (startingRef.current) {
      return;
    }
    startingRef.current = true;
    try {
      const id = await startWorkout.mutateAsync(input);
      setSheetOpen(false);
      open(id);
    } catch (err) {
      console.error('Start workout failed', err);
      Alert.alert(L().sport.workouts.startFailed);
    } finally {
      startingRef.current = false;
    }
  }

  async function finishInProgress(workoutId: string): Promise<void> {
    if (startingRef.current) {
      return;
    }
    startingRef.current = true;
    try {
      await finishWorkout.mutateAsync(workoutId);
    } catch (err) {
      console.error('Finish workout failed', err);
      Alert.alert(L().sport.workouts.finishFailed);
    } finally {
      startingRef.current = false;
    }
  }

  async function onRefresh(): Promise<void> {
    setRefreshing(true);
    try {
      await refreshTraining(queryClient);
    } finally {
      setRefreshing(false);
    }
  }

  function workoutRow(workout: WorkoutLog) {
    return (
      <EntryRow
        key={workout.id}
        onPress={() => open(workout.id)}
        aside={
          <View style={styles.rowRight}>
            {sessionVolume(workout) > 0 ? (
              <Text style={[styles.rowMeta, { color: theme.colors.inkSecondary }]}>
                {formatNumber(toUnit(sessionVolume(workout)))} {weightUnit()}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Refaire ${workout.name}`}
              hitSlop={8}
              style={styles.redo}
              onPress={() => redo(workout.id)}
            >
              <Text style={[styles.redoText, { color: theme.colors.accentText }]}>{L().sport.more.redo}</Text>
            </Pressable>
          </View>
        }
      >
        <Text style={[styles.rowName, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
          {workout.name}
        </Text>
        <Text style={[styles.rowMeta, { color: theme.colors.inkSecondary }]}>
          {workoutRowMeta(workout)}
          {workout.perceivedEffort !== null ? (
            <Text accessibilityLabel={L().sport.labels.effortSuffix(workout.perceivedEffort)}>
              {' · '}
              <Text style={{ color: theme.colors[effortTone(workout.perceivedEffort)!] }}>●</Text>{' '}
              {workout.perceivedEffort}
            </Text>
          ) : null}
        </Text>
      </EntryRow>
    );
  }

  // Mel, 2026-11-06 — « je n'ai pas le résumé dans mes séances » (a run with
  // the watch alone): the watch's outings sit among the sessions, by date;
  // a tap shows the outing (its map and what the watch measured).
  function outingRow(outing: WatchSession) {
    const facts = [outingWhen(outing), formatDuration(outingSeconds(outing))];
    if (outing.distanceM) facts.push(formatKm(outing.distanceM));
    return (
      <EntryRow
        key={outing.id}
        onPress={() => router.push({ pathname: '/outings/[id]', params: { id: outing.id } })}
        aside={
          <View style={styles.rowRight}>
            <Icon name="watch" size={14} color={theme.colors.inkSecondary} />
            <Text style={[styles.rowMeta, { color: theme.colors.inkSecondary }]}>{L().sport.outing.watch}</Text>
          </View>
        }
      >
        <Text style={[styles.rowName, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
          {outing.title || OUTING_LABEL[outing.kind]}
        </Text>
        <Text style={[styles.rowMeta, { color: theme.colors.inkSecondary }]}>{facts.join(' · ')}</Text>
      </EntryRow>
    );
  }

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Mel, 2026-10-11: the cards in Mel's order (« Ranger les cartes »). */}
        <ArrangeableStack
          storageKey="sport.seances"
          cards={[
            {
              id: 'start',
              name: L().sport.workouts.startCard,
              node: (
                <>
                  {todays.map((session) => (
                    <Pressable
                      key={session.key}
                      accessibilityRole="button"
                      accessibilityLabel={L().sport.workouts.startThis(session.title)}
                      style={[styles.startButton, { backgroundColor: theme.colors.accent }]}
                      onPress={() => void planned.start(session)}
                    >
                      <Icon
                        name="play"
                        size={18}
                        color={theme.colors.accentForeground}
                        fill={theme.colors.accentForeground}
                      />
                      <Text
                        numberOfLines={1}
                        style={[styles.startButtonText, { color: theme.colors.accentForeground }]}
                      >
                        {session.title}
                      </Text>
                    </Pressable>
                  ))}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      todays.length > 0 ? L().sport.workouts.startOther : L().sport.workouts.startCard
                    }
                    style={
                      todays.length > 0
                        ? styles.otherStart
                        : [styles.startButton, { backgroundColor: theme.colors.accent }]
                    }
                    onPress={() => setSheetOpen(true)}
                  >
                    {todays.length > 0 ? (
                      <Text style={[styles.redoText, { color: theme.colors.accentText }]}>
                        {L().sport.workouts.another}
                      </Text>
                    ) : (
                      <>
                        <Icon
                          name="play"
                          size={18}
                          color={theme.colors.accentForeground}
                          fill={theme.colors.accentForeground}
                        />
                        <Text style={[styles.startButtonText, { color: theme.colors.accentForeground }]}>
                          {L().sport.workouts.startCard}
                        </Text>
                      </>
                    )}
                  </Pressable>

                  <TrainingProfileLink style={styles.profileLink} />
                </>
              ),
            },
            { id: 'forme', name: L().sport.workouts.forme, node: <FormeCard /> },
            { id: 'progress', name: L().sport.workouts.progress, node: <SessionProgressCard workouts={all} /> },
            { id: 'muscles', name: L().sport.workouts.muscles, node: <MuscleWeekCard workouts={all} /> },
            {
              id: 'running',
              name: L().sport.workouts.running,
              node:
                running.length > 0 ? (
                  <>
                    {running.map((session) => (
                      <Pressable
                        key={session.id}
                        accessibilityRole="button"
                        accessibilityLabel={L().sport.workouts.resumeLabel(session.name)}
                        style={[
                          styles.banner,
                          { borderColor: theme.colors.accent, backgroundColor: theme.colors.surfaceRaised },
                        ]}
                        onPress={() => open(session.id)}
                      >
                        <Text style={[styles.bannerLabel, { color: theme.colors.accentText }]}>
                          {L().sport.workouts.resume}
                        </Text>
                        <Text style={[styles.bannerName, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                          {session.name}
                          {session.startedAt
                            ? ` · ${formatElapsed((sessionNow(pausedAt[session.id], now) - Date.parse(session.startedAt)) / 1000)}`
                            : ''}
                          {pausedAt[session.id] !== undefined ? ` · ${L().sport.pause.paused}` : ''}
                        </Text>
                      </Pressable>
                    ))}
                  </>
                ) : null,
            },
            {
              id: 'history',
              name: L().sport.workouts.history,
              node: (
                <>
                  {isLoading ? (
                    <View>
                      <SkeletonRow />
                      <SkeletonRow />
                      <SkeletonRow />
                    </View>
                  ) : isError ? (
                    <View style={styles.empty}>
                      <Text style={[styles.emptyText, { color: theme.colors.inkSecondary }]}>
                        {L().sport.workouts.loadError}
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        style={[styles.emptyCta, { backgroundColor: theme.colors.accent }]}
                        onPress={() => void refetch()}
                      >
                        <Text style={[styles.emptyCtaText, { color: theme.colors.accentForeground }]}>
                          {L().common.retry}
                        </Text>
                      </Pressable>
                    </View>
                  ) : entries.length === 0 && running.length === 0 ? (
                    <View style={styles.empty}>
                      <Text style={[styles.emptyText, { color: theme.colors.inkSecondary }]}>
                        {L().sport.workouts.empty}
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        style={[styles.emptyCta, { backgroundColor: theme.colors.accent }]}
                        onPress={() => setSheetOpen(true)}
                      >
                        <Text style={[styles.emptyCtaText, { color: theme.colors.accentForeground }]}>
                          {L().sport.workouts.newSession}
                        </Text>
                      </Pressable>
                    </View>
                  ) : (
                    groupByWeek(entries, today).map((group) => {
                      const expanded = (group.weekKey === weekStartKey(today)) !== flipped.has(group.weekKey);
                      return (
                        <View key={group.weekKey} style={styles.group}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityState={{ expanded }}
                            style={styles.groupLine}
                            onPress={() => flip(group.weekKey)}
                          >
                            <Text numberOfLines={1} style={[styles.groupHeader, { color: theme.colors.inkSecondary }]}>
                              {group.header}
                              {weekSummary(workoutsOf(group.workouts))
                                ? ` · ${weekSummary(workoutsOf(group.workouts))}`
                                : ''}
                            </Text>
                            <Icon
                              name={expanded ? 'chevronUp' : 'chevronDown'}
                              size={16}
                              color={theme.colors.inkSecondary}
                            />
                          </Pressable>
                          {expanded
                            ? group.workouts.map((entry) =>
                                entry.kind === 'outing' ? outingRow(entry.outing) : workoutRow(entry.workout),
                              )
                            : null}
                        </View>
                      );
                    })
                  )}
                </>
              ),
            },
          ]}
        />
      </ScrollView>

      <StartWorkoutSheet
        open={sheetOpen}
        workouts={all}
        inProgress={inProgress}
        busy={startWorkout.isPending || finishWorkout.isPending}
        onClose={() => setSheetOpen(false)}
        onStartEmpty={() => void start({ kind: 'empty' })}
        onPlan={() => {
          setSheetOpen(false);
          setPlanOpen(true);
        }}
        onRepeat={(fromWorkoutId) => void start({ kind: 'repeat', fromWorkoutId })}
        onResume={(workoutId) => {
          setSheetOpen(false);
          open(workoutId);
        }}
        onFinishInProgress={(workoutId) => void finishInProgress(workoutId)}
      />
      <PlannedSessionSheet open={planOpen} onClose={() => setPlanOpen(false)} />
    </>
  );
}

// A folded week's line, after the header's count (Mel, 2026-11-02 — « à quoi
// correspond le t ? »; the tonnage left out all the bodyweight work):
// « 5 h 10 · 72 séries ».
function weekSummary(workouts: WorkoutLog[]): string {
  const seconds = workouts.reduce((sum, workout) => sum + (sessionDurationSeconds(workout) ?? 0), 0);
  // Story 30.2: the training's sets (no warm-up, skill work or stretches).
  const sets = workouts
    .flatMap((workout) => workout.exercises)
    .filter((entry) => !excludedFromProgress(entry.section))
    .reduce((sum, entry) => sum + entry.sets.filter((set) => set.completedAt).length, 0);
  const parts: string[] = [];
  if (seconds > 0) parts.push(formatElapsed(seconds));
  if (sets > 0) parts.push(L().sport.workouts.sets(sets));
  return parts.join(' · ');
}

const styles = StyleSheet.create({
  profileLink: { marginHorizontal: 16, marginBottom: 12 },
  scrollContent: {
    paddingBottom: 32,
  },
  // DESIGN.md → primary large: standalone, 15 px, play icon.
  startButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 52,
    marginHorizontal: 16,
    marginTop: 4,
    marginBottom: 12,
    borderRadius: 12,
  },
  startButtonText: {
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
  },
  otherStart: {
    alignSelf: 'center',
    minHeight: 40,
    justifyContent: 'center',
    marginBottom: 8,
  },
  rowRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  redo: {
    minHeight: 32,
    minWidth: 48,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  redoText: {
    fontSize: 13,
    fontWeight: '700',
  },
  banner: {
    marginHorizontal: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 48,
  },
  bannerLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  bannerName: {
    fontSize: 15,
    fontWeight: '500',
    marginTop: 2,
  },
  group: {
    paddingHorizontal: 8,
    marginBottom: 8,
  },
  groupLine: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    paddingRight: 8,
  },
  groupHeader: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.5,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  rowName: {
    fontSize: 15,
    fontWeight: '500',
  },
  rowMeta: {
    fontSize: 13,
    marginTop: 2,
  },
  empty: {
    alignItems: 'center',
    paddingHorizontal: 32,
    paddingVertical: 64,
    gap: 16,
  },
  emptyText: {
    fontSize: 15,
    textAlign: 'center',
  },
  emptyCta: {
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 20,
    justifyContent: 'center',
  },
  emptyCtaText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
