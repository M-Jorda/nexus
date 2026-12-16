import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { KeyboardModal } from '../ui/Keyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ExerciseLoadUnit } from '@nexus/types';
import { useMe } from '../../hooks/useUser';
import { TRAINING_KEY } from '../../hooks/useTraining';
import { todayDateKey } from '../../lib/format';
import { workedColors } from '../../lib/muscles';
import {
  applyPlanToWorkout,
  createPlannedSession,
  planChanges,
  planSession,
  type BalanceFocus,
  type SessionPlan,
} from '../../training/session-planner';
import * as trainingRepo from '../../offline/training-repo';
import { MuscleMap } from './MuscleMap';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';
import { formatLoad, withLoadUnit } from '../../lib/units';

function setsLabel(item: SessionPlan['exercises'][number], loadUnit?: ExerciseLoadUnit | null): string {
  const work = item.durationSec !== null ? `${item.durationSec} s` : `${item.reps ?? '?'}`;
  return [
    `${item.sets} × ${work}`,
    item.weightKg !== null ? withLoadUnit(loadUnit, () => formatLoad(item.weightKg!)) : null,
    item.restSec !== null ? `repos ${item.restSec} s` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

// Mel, 2026-10-06 — the coach's proposal, previewed before it becomes a
// session: a whole session (from the training profile) or, with `focus`,
// today's session adjusted (what is added, kept and removed).
export function PlannedSessionSheet({
  open,
  focus,
  onClose,
}: {
  open: boolean;
  focus?: BalanceFocus;
  onClose: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  // Story 32.1: each known exercise's own load unit.
  const { data: known } = useQuery({
    queryKey: [...TRAINING_KEY, 'exercises', 'load-units'],
    queryFn: () => trainingRepo.listExercises({ includeArchived: true }),
  });
  const unitOf = new Map((known ?? []).map((exercise) => [exercise.id, exercise.settings?.loadUnit ?? null]));
  const profile = me?.personalInfo?.trainingProfile ?? null;
  const [plan, setPlan] = useState<SessionPlan | null>(null);
  // Adjusting: today's exercises the plan leaves out (none of their sets done).
  const [removed, setRemoved] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Without a profile, a whole session asks for it first (once).
  const [skipProfile, setSkipProfile] = useState(false);
  const needsProfile = !focus && !profile && !skipProfile;

  async function propose(): Promise<void> {
    setBusy(true);
    setError(null);
    setPlan(null);
    try {
      const next = await planSession({ profile, focus, today: todayDateKey() });
      const workout = focus ? await trainingRepo.getWorkoutTree(focus.workoutId) : null;
      setRemoved(workout ? planChanges(next, workout).removed : []);
      setPlan(next);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : L().sport.planner.noAnswer);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (open && !needsProfile && !plan && !busy) void propose();
    if (!open) {
      setPlan(null);
      setError(null);
      setSkipProfile(false);
    }
    // Once per opening (or once the profile question is answered).
  }, [open, needsProfile]);

  async function create(): Promise<void> {
    if (!plan) return;
    setBusy(true);
    try {
      if (focus) {
        await applyPlanToWorkout(plan, focus.workoutId);
        await queryClient.invalidateQueries({ queryKey: TRAINING_KEY });
        onClose();
        return;
      }
      const id = await createPlannedSession(plan, todayDateKey());
      await queryClient.invalidateQueries({ queryKey: TRAINING_KEY });
      onClose();
      router.push(`/workouts/${id}`);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : L().sport.planner.notCreated);
    } finally {
      setBusy(false);
    }
  }

  function openProfile(): void {
    onClose();
    router.push('/training-profile');
  }

  const link = (label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" style={styles.link} onPress={onPress} disabled={busy}>
      <Text style={{ color: theme.colors.accentText, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );

  return (
    <KeyboardModal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}
        accessibilityRole="button"
        accessibilityLabel={L().common.close}
        onPress={onClose}
      />
      <View
        accessibilityViewIsModal
        style={[styles.sheet, { backgroundColor: theme.colors.surfaceRaised, paddingBottom: insets.bottom + 16 }]}
      >
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>
          {focus ? L().sport.planner.adjusted : L().sport.planner.proposed}
        </Text>
        {needsProfile ? (
          <>
            <Text style={[styles.text, { color: theme.colors.inkSecondary }]}>{L().sport.more.fillProfile}</Text>
            <Pressable
              accessibilityRole="button"
              style={[styles.primary, { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
              onPress={openProfile}
            >
              <Text style={[styles.primaryText, { color: theme.colors.accentForeground }]}>
                {L().sport.planner.profile}
              </Text>
            </Pressable>
            {link(L().sport.planner.without, () => setSkipProfile(true))}
          </>
        ) : busy && !plan ? (
          <View style={styles.loading}>
            <ActivityIndicator color={theme.colors.accentText} />
            <Text style={[styles.text, { color: theme.colors.inkSecondary }]}>{L().sport.planner.preparing}</Text>
          </View>
        ) : plan ? (
          <>
            <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
              <Text style={[styles.planName, { color: theme.colors.inkPrimary }]}>{plan.name}</Text>
              {plan.summary ? (
                <Text style={[styles.text, { color: theme.colors.inkSecondary }]}>{plan.summary}</Text>
              ) : null}
              {plan.exercises.map((item, index) => (
                <View
                  key={`${item.name}-${index}`}
                  style={[
                    styles.item,
                    { backgroundColor: theme.colors.surfaceOverlay, borderRadius: theme.rounded.md },
                  ]}
                >
                  {item.primary.length > 0 ? (
                    <MuscleMap colors={workedColors(item, theme.colors.accent)} width={18} labels={false} />
                  ) : null}
                  <View style={styles.itemText}>
                    <Text style={[styles.itemName, { color: theme.colors.inkPrimary }]}>
                      {item.name}
                      {item.exerciseId ? '' : '  · nouveau'}
                    </Text>
                    <Text style={[styles.itemSets, { color: theme.colors.accentText }]}>
                      {setsLabel(item, item.exerciseId ? unitOf.get(item.exerciseId) : null)}
                    </Text>
                    {item.why ? (
                      <Text style={[styles.itemWhy, { color: theme.colors.inkSecondary }]}>{item.why}</Text>
                    ) : null}
                  </View>
                </View>
              ))}
              {removed.length > 0 ? (
                <Text style={[styles.text, { color: theme.colors.inkSecondary }]}>
                  {L().sport.labels.removed(removed.join(', '))}
                </Text>
              ) : null}
            </ScrollView>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              style={[
                styles.primary,
                { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md },
                busy && styles.disabled,
              ]}
              onPress={() => void create()}
            >
              <Text style={[styles.primaryText, { color: theme.colors.accentForeground }]}>
                {focus ? L().sport.planner.apply : L().sport.planner.create}
              </Text>
            </Pressable>
            <View style={styles.links}>
              {link(L().sport.planner.another, () => void propose())}
              {link(L().sport.planner.profile, openProfile)}
            </View>
          </>
        ) : (
          link(L().common.retry, () => void propose())
        )}
        {error ? <Text style={[styles.text, { color: theme.colors.danger }]}>{error}</Text> : null}
      </View>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1 },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 10,
    maxHeight: '88%',
  },
  title: { fontSize: 18, fontWeight: '600' },
  text: { fontSize: 13, lineHeight: 19 },
  loading: { alignItems: 'center', gap: 10, paddingVertical: 24 },
  list: { flexGrow: 0 },
  listContent: { gap: 8 },
  planName: { fontSize: 17, fontWeight: '800' },
  item: { flexDirection: 'row', gap: 10, padding: 10, alignItems: 'center' },
  itemText: { flex: 1, gap: 2 },
  itemName: { fontSize: 15, fontWeight: '600' },
  itemSets: { fontSize: 13, fontWeight: '600' },
  itemWhy: { fontSize: 12 },
  primary: { minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 16, fontWeight: '600' },
  links: { flexDirection: 'row', justifyContent: 'space-between' },
  link: { minHeight: 44, justifyContent: 'center' },
  disabled: { opacity: 0.5 },
});
