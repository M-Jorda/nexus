import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { KeyboardModal } from '../ui/Keyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RestChoice } from './RestChoice';
import type { SessionRests } from '../../lib/training-prefs';
import { useKeyboardOverlap } from '../ui/useKeyboardOverlap';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-11-11 — this session's rests (by its name, not shared with
// the other sessions): between sets, for all its exercises, and between
// exercises. « Par exo »: each exercise keeps its own rest.
export function SessionRestSheet({
  open,
  name,
  current,
  onClose,
  onChoose,
}: {
  open: boolean;
  name: string;
  current: SessionRests;
  onClose: () => void;
  onChoose: (rests: SessionRests) => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardOverlap();
  return (
    <KeyboardModal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}
        accessibilityRole="button"
        accessibilityLabel={L().common.close}
        onPress={onClose}
      />
      <View
        ref={keyboard.ref}
        accessibilityViewIsModal
        style={[
          styles.sheet,
          {
            backgroundColor: theme.colors.surfaceRaised,
            paddingBottom: (keyboard.overlap > 0 ? keyboard.overlap : insets.bottom) + 16,
            borderColor: theme.colors.borderHairline,
          },
        ]}
      >
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]} numberOfLines={2}>
          {L().sport.rest.sessionTitle(name)}
        </Text>
        <ScrollView contentContainerStyle={styles.body}>
          <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().sport.rest.sessionHint}</Text>
          <RestChoice
            label={L().sport.rest.betweenExercises}
            unsetLabel={L().sport.rest.perExercise}
            current={current.transition}
            onChoose={(transition) => onChoose({ ...current, transition })}
          />
          <Pressable
            accessibilityRole="button"
            style={[styles.done, { backgroundColor: theme.colors.accent }]}
            onPress={onClose}
          >
            <Text style={[styles.doneText, { color: theme.colors.accentForeground }]}>{L().sport.reorder.done}</Text>
          </Pressable>
        </ScrollView>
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
    maxHeight: '85%',
  },
  body: { gap: 8 },
  done: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  doneText: { fontSize: 16, fontWeight: '700' },
  title: {
    fontSize: 18,
    fontWeight: '600',
  },
  hint: {
    fontSize: 13,
  },
});
