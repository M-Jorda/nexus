import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { workedMuscles, type WorkoutLog } from '@nexus/types';
import { L } from '../../../i18n';
import { MUSCLE_LABELS, workedColors } from '../../../lib/muscles';
import { useTheme } from '../../../theme/useTheme';
import { CoachReviewCard } from '../CoachReviewCard';
import { MuscleMap } from '../MuscleMap';

// The muscles worked beside the coach's review, shortened; unfolded, all that
// CoachReviewCard shows. No review yet: the muscles alone.
export function RecapCoach({ workout }: { workout: WorkoutLog }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const t = L().sport.recap;
  const worked = workedMuscles(workout.exercises);
  const names = [...worked.primary, ...worked.secondary].map((muscle) => MUSCLE_LABELS[muscle]).join(', ');
  const review = workout.coachReview ?? null;
  const hasMuscles = names !== '';
  const collapsed = review !== null && !open;
  const card = [styles.card, { backgroundColor: theme.colors.surfaceRaised, borderRadius: theme.rounded.md }];
  const map = hasMuscles ? (
    <View accessible accessibilityLabel={t.muscles(names)}>
      <MuscleMap colors={workedColors(worked, theme.colors.accent)} width={34} labels={false} />
    </View>
  ) : null;
  const link = (text: string) => <Text style={[styles.link, { color: theme.colors.accentText }]}>{text}</Text>;

  return (
    <>
      {collapsed ? (
        <Pressable accessibilityRole="button" style={card} onPress={() => setOpen(true)}>
          {map}
          <View style={styles.texts}>
            <Text style={[styles.eyebrow, { color: theme.colors.inkSecondary }]}>{t.coach}</Text>
            <Text numberOfLines={3} style={[styles.summary, { color: theme.colors.inkPrimary }]}>
              {review.summary}
            </Text>
            {link(`${t.readMore} ›`)}
          </View>
        </Pressable>
      ) : map ? (
        <View style={[card, styles.alone]}>{map}</View>
      ) : null}
      {review && open ? (
        <>
          <CoachReviewCard review={review} sessionName={workout.name} />
          <Pressable accessibilityRole="button" style={styles.less} onPress={() => setOpen(false)}>
            {link(t.readLess)}
          </Pressable>
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: 12, marginHorizontal: 12, marginBottom: 10, padding: 12 },
  alone: { justifyContent: 'center' },
  texts: { flex: 1, gap: 4 },
  eyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  summary: { fontSize: 14, lineHeight: 20 },
  link: { fontSize: 13, fontWeight: '600' },
  less: { minHeight: 44, marginHorizontal: 24, marginTop: -6, justifyContent: 'center' },
});
