import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Exercise, ExerciseCoach } from '@nexus/types';
import { useTheme } from '../../../theme/useTheme';
import { Icon } from '../../ui/Icon';
import { L } from '../../../i18n';

const kindTag = (kind: ExerciseCoach['kind']): string =>
  kind === 'deload' ? L().sport.exerciseRow.deload : kind === 'swap' ? L().sport.exerciseRow.swap : '';

// The coach's advice on one line; a touch unfolds its reason, "Expliquer" and
// "Ignorer". Nothing when there is no advice or it was set aside.
export function CoachLine({
  exercise,
  onExplain,
  onDismiss,
}: {
  exercise: Exercise;
  onExplain: () => void;
  onDismiss: () => void;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const coach = exercise.coach;
  if (!coach || coach.dismissed) return null;
  const caution = coach.kind === 'down' || coach.kind === 'deload';
  return (
    <View style={[styles.box, { backgroundColor: theme.colors.surfaceOverlay }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${L().sport.exerciseRow.advice(coach.text)}. ${L().sport.running.unfoldAdvice}`}
        style={styles.line}
        onPress={() => setOpen((value) => !value)}
      >
        <Text
          numberOfLines={open ? undefined : 1}
          style={[styles.text, { color: caution ? theme.colors.warningText : theme.colors.inkPrimary }]}
        >
          <Text style={{ color: theme.colors.accentText, fontWeight: '700' }}>Coach · {kindTag(coach.kind)}</Text>
          {coach.text}
        </Text>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={16} color={theme.colors.inkSecondary} />
      </Pressable>
      {open ? (
        <>
          {coach.reason ? (
            <Text style={[styles.reason, { color: theme.colors.inkSecondary }]}>{coach.reason}</Text>
          ) : null}
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={L().sport.exerciseRow.explainLabel}
              style={styles.action}
              onPress={onExplain}
            >
              <Text style={[styles.actionText, { color: theme.colors.accentText }]}>
                {L().sport.exerciseRow.explain}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={L().sport.exerciseRow.ignoreLabel}
              style={styles.action}
              onPress={onDismiss}
            >
              <Text style={[styles.actionText, { color: theme.colors.inkSecondary }]}>
                {L().sport.exerciseRow.ignore}
              </Text>
            </Pressable>
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 10, paddingHorizontal: 12 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  text: { flex: 1, fontSize: 14, lineHeight: 19 },
  reason: { fontSize: 13, lineHeight: 18 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 20 },
  action: { minHeight: 40, justifyContent: 'center' },
  actionText: { fontSize: 13, fontWeight: '600' },
});
