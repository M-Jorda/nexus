import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { KeyboardModal } from '../ui/Keyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { WorkoutLog } from '@nexus/types';
import { formatShortDate, isFinished } from '../../lib/training-format';
import { todayDateKey } from '../../lib/format';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

const REPEAT_CHOICES = 8;

// DL-UX-16: "+ Nouvelle séance" → Vide or Refaire… (recent finished
// sessions). While a session is unfinished the sheet only offers to resume
// it or finish it — two sessions running at once is never what Mel means at
// the gym, so starting another one takes that explicit extra step.
export function StartWorkoutSheet({
  open,
  workouts,
  inProgress,
  busy,
  onClose,
  onStartEmpty,
  onPlan,
  onRepeat,
  onResume,
  onFinishInProgress,
}: {
  open: boolean;
  workouts: WorkoutLog[];
  inProgress: WorkoutLog | null;
  busy: boolean;
  onClose: () => void;
  onStartEmpty: () => void;
  // Mel, 2026-10-06: a session the AI coach composes (PlannedSessionSheet).
  onPlan: () => void;
  onRepeat: (workoutId: string) => void;
  onResume: (workoutId: string) => void;
  onFinishInProgress: (workoutId: string) => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const today = todayDateKey();
  const finished = workouts.filter(isFinished).slice(0, REPEAT_CHOICES);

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
        style={[
          styles.sheet,
          {
            backgroundColor: theme.colors.surfaceRaised,
            paddingBottom: insets.bottom + 16,
            borderColor: theme.colors.borderHairline,
          },
        ]}
      >
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().sport.start.title}</Text>

        {inProgress ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Reprendre ${inProgress.name}`}
              disabled={busy}
              style={[styles.primary, { backgroundColor: theme.colors.accent }, busy && styles.disabled]}
              onPress={() => onResume(inProgress.id)}
            >
              <Text style={[styles.primaryText, { color: theme.colors.accentForeground }]}>
                Reprendre {inProgress.name}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={L().sport.start.finishFirst(inProgress.name)}
              disabled={busy}
              style={[styles.choice, { borderColor: theme.colors.borderHairline }, busy && styles.disabled]}
              onPress={() => onFinishInProgress(inProgress.id)}
            >
              <Text style={[styles.choiceText, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                {L().sport.start.finish(inProgress.name)}
              </Text>
              <Text style={[styles.choiceMeta, { color: theme.colors.inkSecondary }]}>{L().sport.start.thenNew}</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={L().sport.start.emptyLabel}
              disabled={busy}
              style={[styles.choice, { borderColor: theme.colors.borderHairline }, busy && styles.disabled]}
              onPress={onStartEmpty}
            >
              <Text style={[styles.choiceText, { color: theme.colors.inkPrimary }]}>{L().sport.start.empty}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={L().sport.start.coachLabel}
              disabled={busy}
              style={[styles.choice, { borderColor: theme.colors.accent }, busy && styles.disabled]}
              onPress={onPlan}
            >
              <Text style={[styles.choiceText, { color: theme.colors.accentText }]}>{L().sport.start.coach}</Text>
              <Text style={[styles.choiceMeta, { color: theme.colors.inkSecondary }]}>{L().sport.start.coachHint}</Text>
            </Pressable>

            {finished.length > 0 ? (
              <>
                <Text style={[styles.sectionLabel, { color: theme.colors.inkSecondary }]}>{L().sport.start.redo}</Text>
                <ScrollView style={styles.list}>
                  {finished.map((workout) => (
                    <Pressable
                      key={workout.id}
                      accessibilityRole="button"
                      accessibilityLabel={L().sport.more.redoOf(workout.name, formatShortDate(workout.date, today))}
                      disabled={busy}
                      style={[styles.choice, { borderColor: theme.colors.borderHairline }, busy && styles.disabled]}
                      onPress={() => onRepeat(workout.id)}
                    >
                      <Text style={[styles.choiceText, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                        {workout.name}
                      </Text>
                      <Text style={[styles.choiceMeta, { color: theme.colors.inkSecondary }]}>
                        {formatShortDate(workout.date, today)}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </>
            ) : null}
          </>
        )}
      </View>
    </KeyboardModal>
  );
}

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
    maxHeight: '80%',
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 4,
  },
  primary: {
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  primaryText: {
    fontSize: 15,
    fontWeight: '600',
  },
  choice: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  choiceText: {
    fontSize: 15,
    fontWeight: '500',
  },
  choiceMeta: {
    fontSize: 13,
    marginTop: 2,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.5,
    marginTop: 8,
  },
  list: {
    flexGrow: 0,
  },
  disabled: {
    opacity: 0.4,
  },
});
