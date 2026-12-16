import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TextField } from '../ui/TextField';
import { KeyboardModal } from '../ui/Keyboard';
import { useKeyboardOverlap } from '../ui/useKeyboardOverlap';
import { DEFAULT_VARIANTS, addVariant, getVariants, removeVariant } from '../../lib/set-variants';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-10-23 — a set's variant (« Tempo 3-2-1 », « 1½ », or a new one):
// harder without more reps, compared only with the sets of the same variant.
export function VariantSheet({
  open,
  current,
  onPick,
  onClose,
}: {
  open: boolean;
  // The set's variant now (null: normal).
  current: string | null;
  onPick: (variant: string | null) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardOverlap();
  const [variants, setVariants] = useState<string[]>([...DEFAULT_VARIANTS]);
  const [draft, setDraft] = useState('');

  useEffect(() => {
    if (open) {
      setDraft('');
      void getVariants().then(setVariants);
    }
  }, [open]);

  async function create(): Promise<void> {
    const name = await addVariant(draft);
    if (name) onPick(name);
  }

  function confirmRemove(name: string): void {
    if ((DEFAULT_VARIANTS as readonly string[]).includes(name)) return;
    Alert.alert(name, L().sport.variant.dropQuestion, [
      { text: L().common.cancel, style: 'cancel' },
      {
        text: L().sport.variant.drop,
        style: 'destructive',
        onPress: () => void removeVariant(name).then(() => getVariants().then(setVariants)),
      },
    ]);
  }

  const option = (label: string, value: string | null) => {
    const on = value === current;
    return (
      <Pressable
        key={label}
        accessibilityRole="radio"
        accessibilityState={{ checked: on }}
        style={[
          styles.option,
          { borderColor: on ? theme.colors.accent : theme.colors.borderHairline },
          on && { backgroundColor: theme.colors.accent },
        ]}
        onPress={() => onPick(value)}
        onLongPress={value ? () => confirmRemove(value) : undefined}
      >
        <Text style={[styles.optionText, { color: on ? theme.colors.accentForeground : theme.colors.inkPrimary }]}>
          {label}
        </Text>
      </Pressable>
    );
  };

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
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().sport.variant.title}</Text>
        <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
          {L().sport.variant.hint}
        </Text>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.options} keyboardShouldPersistTaps="handled">
          {option(L().sport.variant.normal, null)}
          {variants.map((name) => option(name, name))}
        </ScrollView>
        <View style={styles.newRow}>
          <TextField
            accessibilityLabel={L().sport.variant.new}
            value={draft}
            onChangeText={setDraft}
            maxLength={40}
            placeholder={L().sport.variant.newPlaceholder}
            placeholderTextColor={theme.colors.inkDisabled}
            returnKeyType="done"
            onSubmitEditing={() => void create()}
            style={[styles.input, { color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline }]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !draft.trim() }}
            disabled={!draft.trim()}
            style={[styles.add, { backgroundColor: theme.colors.accent }, !draft.trim() && styles.disabled]}
            onPress={() => void create()}
          >
            <Text style={[styles.addText, { color: theme.colors.accentForeground }]}>{L().sport.variant.add}</Text>
          </Pressable>
        </View>
      </View>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1 },
  sheet: {
    maxHeight: '80%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 10,
  },
  title: { fontSize: 18, fontWeight: '600' },
  hint: { fontSize: 13, lineHeight: 18 },
  scroll: { flexGrow: 0 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: { minHeight: 44, borderWidth: 1, borderRadius: 22, paddingHorizontal: 16, justifyContent: 'center' },
  optionText: { fontSize: 15, fontWeight: '500' },
  newRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 15 },
  add: { minHeight: 48, borderRadius: 12, paddingHorizontal: 16, justifyContent: 'center' },
  addText: { fontSize: 15, fontWeight: '600' },
  disabled: { opacity: 0.4 },
});
