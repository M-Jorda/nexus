import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MUSCLE_IDS, type Exercise, type MuscleId } from '@nexus/types';
import { MUSCLE_LABELS, workedColors } from '../../lib/muscles';
import * as trainingRepo from '../../offline/training-repo';
import { MuscleMap } from './MuscleMap';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

type Role = 'primary' | 'secondary' | null;

// Mel, 2026-10-06 — the muscles an exercise works, as the AI chose them;
// each touch cycles a muscle: none → main → secondary → none. Mel's choice
// is kept (the AI never overwrites it).
export function MusclesEditor({ exercise, onChanged }: { exercise: Exercise; onChanged: () => void }) {
  const theme = useTheme();
  const muscles = exercise.muscles ?? { primary: [], secondary: [], by: 'mel' as const };
  const role = (muscle: MuscleId): Role =>
    muscles.primary.includes(muscle) ? 'primary' : muscles.secondary.includes(muscle) ? 'secondary' : null;

  async function cycle(muscle: MuscleId): Promise<void> {
    const next: Role = role(muscle) === null ? 'primary' : role(muscle) === 'primary' ? 'secondary' : null;
    const primary = muscles.primary.filter((item) => item !== muscle);
    const secondary = muscles.secondary.filter((item) => item !== muscle);
    if (next === 'primary') primary.push(muscle);
    if (next === 'secondary') secondary.push(muscle);
    await trainingRepo.setExerciseMuscles(exercise.id, {
      primary,
      secondary,
      by: 'mel',
      // The catalog entry stays (exercise-catalog.ts).
      ...(muscles.catalogId !== undefined && { catalogId: muscles.catalogId }),
    });
    onChanged();
  }

  return (
    <View
      style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
    >
      <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
        {L().sport.muscles.title(exercise.muscles ? (exercise.muscles.by === 'ai' ? 'ai' : 'me') : null)}
      </Text>
      <View style={styles.row}>
        <MuscleMap colors={workedColors(muscles, theme.colors.accent)} width={40} />
        <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
          {exercise.muscles ? L().sport.muscles.tapHint : L().sport.muscles.aiHint}
        </Text>
      </View>
      <View style={styles.chips}>
        {MUSCLE_IDS.map((muscle) => {
          const current = role(muscle);
          return (
            <Pressable
              key={muscle}
              accessibilityRole="button"
              accessibilityLabel={L().sport.muscles.role(MUSCLE_LABELS[muscle], current ?? null)}
              onPress={() => void cycle(muscle)}
              style={[
                styles.chip,
                {
                  borderRadius: theme.rounded.md,
                  borderColor: current ? theme.colors.accent : theme.colors.borderHairline,
                  backgroundColor:
                    current === 'primary'
                      ? theme.colors.accent
                      : current === 'secondary'
                        ? `${theme.colors.accent}33`
                        : 'transparent',
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: current ? '600' : '400',
                  color: current === 'primary' ? theme.colors.accentForeground : theme.colors.inkPrimary,
                }}
              >
                {MUSCLE_LABELS[muscle]}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 12, gap: 10 },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  hint: { flex: 1, fontSize: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1, paddingHorizontal: 10, minHeight: 32, justifyContent: 'center' },
});
