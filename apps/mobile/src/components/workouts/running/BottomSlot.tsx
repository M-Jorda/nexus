import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDurationInput } from '../../../lib/training-format';
import { useSessionClock } from '../useSessionClock';
import { useTheme } from '../../../theme/useTheme';
import { L } from '../../../i18n';

export const BOTTOM_SLOT_HEIGHT = 96;

// The running screen's bottom: a slot of constant height, so nothing above it
// moves when a rest starts or ends. Resting: the countdown (RestTimerWatcher
// beeps at the end and clears it); else what comes next.
export function BottomSlot({
  endsAt,
  lengthMs,
  emom,
  next,
  allDone,
  onAdd,
  onSkip,
  onFinish,
}: {
  endsAt: number | null;
  lengthMs: number;
  // The rest runs to the next EMOM start.
  emom: boolean;
  // What is to do now (resting) or after it.
  next: { resting: string | null; idle: string | null };
  allDone: boolean;
  onAdd: (seconds: number) => void;
  onSkip: () => void;
  onFinish: () => void;
}) {
  const theme = useTheme();
  const now = useSessionClock(endsAt !== null, 250);
  const remaining = endsAt === null ? 0 : Math.max(0, endsAt - now);
  const time = formatDurationInput(Math.ceil(remaining / 1000));

  const action = (label: string, spoken: string, onPress: () => void, strong = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      style={[styles.action, { backgroundColor: theme.colors.surfaceBase }]}
      onPress={onPress}
    >
      <Text
        style={[
          styles.actionText,
          strong && styles.strong,
          { color: strong ? theme.colors.accent2 : theme.colors.inkPrimary },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );

  return (
    <View style={[styles.slot, { backgroundColor: theme.colors.surfaceOverlay }]}>
      <View style={[styles.gauge, { backgroundColor: theme.colors.borderHairline }]}>
        {remaining > 0 && lengthMs > 0 ? (
          <View
            style={[
              styles.gaugeFill,
              { backgroundColor: theme.colors.accent2, width: `${Math.min(100, (remaining / lengthMs) * 100)}%` },
            ]}
          />
        ) : null}
      </View>
      <View style={styles.row}>
        {remaining > 0 ? (
          <>
            <View style={styles.texts}>
              <Text
                accessibilityLabel={L().sport.running.restLeft(time)}
                style={[styles.countdown, { color: theme.colors.accent2 }]}
              >
                {time}
              </Text>
              <Text numberOfLines={1} style={[styles.hint, { color: theme.colors.inkSecondary }]}>
                {[
                  emom ? L().sport.running.emom : L().sport.running.rest,
                  next.resting ? L().sport.running.then(next.resting) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            {action('−15 s', L().sport.bits.removeRest, () => onAdd(-15))}
            {action('+15 s', L().sport.bits.addRest, () => onAdd(15))}
            {action(L().sport.bits.skip, L().sport.bits.skipRest, onSkip, true)}
          </>
        ) : allDone ? (
          <>
            <Text style={[styles.title, styles.texts, { color: theme.colors.inkPrimary }]}>
              {L().sport.running.allDone}
            </Text>
            <Pressable
              accessibilityRole="button"
              style={[styles.finish, { backgroundColor: theme.colors.accent }]}
              onPress={onFinish}
            >
              <Text style={[styles.finishText, { color: theme.colors.accentForeground }]}>
                {L().sport.running.finish}
              </Text>
            </Pressable>
          </>
        ) : (
          <View style={styles.texts}>
            <Text
              accessibilityLiveRegion="polite"
              style={[styles.hint, { color: theme.colors.inkSecondary }]}
              numberOfLines={1}
            >
              {endsAt !== null ? L().sport.bits.restOver : L().sport.running.next}
            </Text>
            <Text numberOfLines={2} style={[styles.title, { color: theme.colors.inkPrimary }]}>
              {(endsAt !== null ? next.resting : next.idle) ?? L().sport.running.sessionEnd}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  slot: { height: BOTTOM_SLOT_HEIGHT },
  gauge: { height: 4 },
  gaugeFill: { height: 4 },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16 },
  texts: { flex: 1 },
  countdown: { fontSize: 36, lineHeight: 42, fontWeight: '800', fontVariant: ['tabular-nums'] },
  hint: { fontSize: 12 },
  title: { fontSize: 17, fontWeight: '700' },
  action: {
    minWidth: 54,
    height: 52,
    paddingHorizontal: 8,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: { fontSize: 14, fontVariant: ['tabular-nums'] },
  strong: { fontWeight: '700' },
  finish: { height: 52, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  finishText: { fontSize: 15, fontWeight: '700' },
});
