import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import type { Exercise } from '@nexus/types';
import { KeyboardModal } from '../ui/Keyboard';
import { ExercisePickerSheet } from './ExercisePickerSheet';
import * as trainingRepo from '../../offline/training-repo';
import { TRAINING_KEY } from '../../hooks/useTraining';
import { autoWorkoutName } from '../../lib/training-format';
import { todayDateKey } from '../../lib/format';
import { formatShortDate } from '../../lib/display';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Story 32.1 (c) — quick actions: swap for a variant, duplicate, add to a
// session. (The own photo, Story 30.4, is its own card beside this one.)
export function ExerciseActionsCard({ exercise }: { exercise: Exercise }) {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const texts = L().sport.exerciseSheet;
  const [swapping, setSwapping] = useState(false);
  const [sessions, setSessions] = useState<Array<{ id: string; name: string; date: string }> | null>(null);
  const [busy, setBusy] = useState(false);
  // A swap is for a variant of the same kind: same tracking type, not itself.
  const variantOnly = useCallback(
    (candidate: Exercise) => candidate.id !== exercise.id && candidate.trackingType === exercise.trackingType,
    [exercise.id, exercise.trackingType],
  );

  async function run(action: () => Promise<void>): Promise<void> {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: TRAINING_KEY });
    } catch (err) {
      console.warn('Exercise action', err);
      Alert.alert(texts.failed);
    } finally {
      setBusy(false);
    }
  }

  const swap = (toId: string): Promise<void> =>
    run(async () => {
      setSwapping(false);
      try {
        const changed = await trainingRepo.swapExerciseInOpenSessions(exercise.id, toId);
        Alert.alert(changed > 0 ? texts.swapDone(changed) : texts.swapNone);
      } catch (err) {
        if (err instanceof trainingRepo.InvalidTrainingInputError) {
          Alert.alert(texts.swapType);
          return;
        }
        throw err;
      }
    });

  const duplicate = (): Promise<void> =>
    run(async () => {
      const id = await trainingRepo.duplicateExercise(exercise.id, texts.copyWord);
      const copy = (await trainingRepo.listExercises({ includeArchived: true })).find((e) => e.id === id);
      Alert.alert(texts.duplicated(copy?.name ?? exercise.name));
      router.replace({ pathname: '/exercises/[id]', params: { id } });
    });

  async function openSessions(): Promise<void> {
    setSessions(await trainingRepo.listOpenWorkouts());
  }

  const addTo = (workoutId: string | null): Promise<void> =>
    run(async () => {
      setSessions(null);
      const today = todayDateKey();
      const target = workoutId ?? (await trainingRepo.createWorkout({ name: autoWorkoutName(today), date: today }));
      await trainingRepo.addExerciseWithDefaults(target, exercise.id);
      router.push({ pathname: '/workouts/[id]', params: { id: target } });
    });

  const action = (label: string, hint: string | null, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={busy}
      style={[styles.action, { borderColor: theme.colors.borderHairline }]}
      onPress={onPress}
    >
      <Text style={[styles.actionText, { color: theme.colors.accentText }]}>{label}</Text>
      {hint ? <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{hint}</Text> : null}
    </Pressable>
  );

  return (
    <View
      style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
    >
      <Text style={[styles.title, { color: theme.colors.inkSecondary }]}>{texts.actionsTitle}</Text>
      {action(texts.addToSession, null, () => void openSessions())}
      {action(texts.swap, texts.swapHint, () => setSwapping(true))}
      {action(texts.duplicate, null, () => void duplicate())}

      <ExercisePickerSheet
        open={swapping}
        workoutId=""
        onClose={() => setSwapping(false)}
        filter={variantOnly}
        onPick={(toId) => void swap(toId)}
      />

      <KeyboardModal
        visible={sessions !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setSessions(null)}
      >
        <Pressable
          style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}
          accessibilityRole="button"
          accessibilityLabel={L().common.close}
          onPress={() => setSessions(null)}
        />
        <View style={[styles.sheet, { backgroundColor: theme.colors.surfaceRaised }]}>
          <Text style={[styles.sheetTitle, { color: theme.colors.inkPrimary }]}>{texts.pickSession}</Text>
          <ScrollView>
            {(sessions ?? []).map((session) => (
              <Pressable
                key={session.id}
                accessibilityRole="button"
                style={[styles.session, { borderBottomColor: theme.colors.borderHairline }]}
                onPress={() => void addTo(session.id)}
              >
                <Text style={{ color: theme.colors.inkPrimary }} numberOfLines={1}>
                  {formatShortDate(session.date, todayDateKey())} · {session.name}
                </Text>
              </Pressable>
            ))}
            <Pressable accessibilityRole="button" style={styles.session} onPress={() => void addTo(null)}>
              <Text style={{ color: theme.colors.accentText }}>{texts.newSession}</Text>
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardModal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 4, marginTop: 12 },
  title: { fontSize: 12, fontWeight: '500', letterSpacing: 0.5, marginBottom: 4 },
  action: { paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
  actionText: { fontSize: 15, fontWeight: '600' },
  hint: { fontSize: 12, marginTop: 2 },
  backdrop: { flex: 1 },
  sheet: { maxHeight: '60%', padding: 16, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  sheetTitle: { fontSize: 16, fontWeight: '600', marginBottom: 8 },
  session: { paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
});
