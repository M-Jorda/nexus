import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { MuscleId, WorkoutCoachReview } from '@nexus/types';
import { MUSCLE_LABELS } from '../../lib/muscles';
import { MuscleMap } from './MuscleMap';
import { PlannedSessionSheet } from './PlannedSessionSheet';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-10-06 — the AI coach's reading of a session's muscle balance:
// the muscles too little worked in orange, too much in red. `from`: the
// earlier session of the same name it was written for (shown at the start
// of the next one).
// Mel, 2026-10-06: at the start of the next session of the same name
// (`adjustWorkoutId`), « Ajuster cette séance » — today's session adjusted
// within its own body region (PlannedSessionSheet); never an extra session
// for another region (Mel follows a split).
export function CoachReviewCard({
  review,
  from,
  sessionName,
  adjustWorkoutId,
}: {
  review: WorkoutCoachReview;
  from?: string;
  sessionName: string;
  adjustWorkoutId?: string;
}) {
  const theme = useTheme();
  const [balanceOpen, setBalanceOpen] = useState(false);
  const colors: Partial<Record<MuscleId, string>> = {};
  for (const muscle of review.under) colors[muscle] = theme.colors.accent;
  for (const muscle of review.over) colors[muscle] = theme.colors.danger;
  const names = (muscles: MuscleId[]) => muscles.map((muscle) => MUSCLE_LABELS[muscle]).join(', ');

  return (
    <View style={[styles.card, { backgroundColor: theme.colors.surfaceOverlay, borderRadius: theme.rounded.md }]}>
      <Text style={[styles.eyebrow, { color: theme.colors.inkSecondary }]}>
        {from ? L().sport.bits.coachSince(from) : L().sport.bits.coachBalance}
      </Text>
      <View style={styles.row}>
        {review.under.length + review.over.length > 0 ? <MuscleMap colors={colors} width={34} /> : null}
        <View style={styles.texts}>
          {review.lighterWeek ? (
            <Text style={[styles.legend, { color: theme.colors.warningText }]}>{L().sport.bits.lighterWeek}</Text>
          ) : null}
          <Text style={[styles.summary, { color: theme.colors.inkPrimary }]}>{review.summary}</Text>
          {review.under.length > 0 ? (
            <Text style={[styles.legend, { color: theme.colors.accentText }]}>
              {L().sport.bits.tooLittle(names(review.under))}
            </Text>
          ) : null}
          {review.over.length > 0 ? (
            <Text style={[styles.legend, { color: theme.colors.danger }]}>
              {L().sport.bits.tooMuch(names(review.over))}
            </Text>
          ) : null}
        </View>
      </View>
      {review.under.length + review.over.length === 0 ? null : adjustWorkoutId ? (
        <>
          <Pressable
            accessibilityRole="button"
            style={[styles.balance, { borderColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
            onPress={() => setBalanceOpen(true)}
          >
            <Text style={{ color: theme.colors.accentText, fontWeight: '600' }}>{L().sport.bits.adjust}</Text>
          </Pressable>
          <PlannedSessionSheet
            open={balanceOpen}
            focus={{ sessionName, under: review.under, over: review.over, workoutId: adjustWorkoutId }}
            onClose={() => setBalanceOpen(false)}
          />
        </>
      ) : (
        <Text style={[styles.legend, { color: theme.colors.inkSecondary, fontWeight: '400' }]}>
          {L().sport.labels.nextSession(sessionName)}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 12, marginBottom: 10, padding: 12, gap: 8 },
  eyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  texts: { flex: 1, gap: 4 },
  summary: { fontSize: 13, lineHeight: 19 },
  legend: { fontSize: 12, fontWeight: '600' },
  balance: { minHeight: 44, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
