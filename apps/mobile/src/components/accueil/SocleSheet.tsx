import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import { KeyboardModal } from '../ui/Keyboard';
import { KeyboardSheet } from '../ui/Keyboard';
import type { PracticeSocle } from '@nexus/types';
import { useAddSocle, useUpdateSocle } from '../../hooks/useVoies';
import { DismissKeyboardView } from '../ui/DismissKeyboardView';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-09-27 — La Terre: a new objective, required (it makes the full
// day) or secondary (counted on its own, removable at will).
// Read when shown, in the language in use.
const frequencies = (): Array<{ label: string; value: number | null }> => [
  { label: L().accueil.socleSheet.everyDay, value: null },
  ...[1, 2, 3, 4, 5, 6].map((n) => ({ label: L().accueil.socleSheet.perWeek(n), value: n })),
];

// Mel, 2026-10-10: also an existing objective (`socle`), edited — its name,
// required or not, and how many times a week.
export function SocleSheet({
  open,
  onClose,
  socle = null,
}: {
  open: boolean;
  onClose: () => void;
  socle?: PracticeSocle | null;
}) {
  const theme = useTheme();
  const addSocle = useAddSocle();
  const updateSocle = useUpdateSocle();
  const [name, setName] = useState('');
  const [required, setRequired] = useState(false);
  // Mel, 2026-10-10 — « 3 fois par semaine », not only every day (null).
  const [timesPerWeek, setTimesPerWeek] = useState<number | null>(null);

  useEffect(() => {
    if (open) {
      setName(socle?.name ?? '');
      setRequired(socle?.required ?? false);
      setTimesPerWeek(socle?.timesPerWeek ?? null);
    }
  }, [open]);

  const canSave = name.trim().length > 0 && !addSocle.isPending && !updateSocle.isPending;

  async function onSave(): Promise<void> {
    if (!canSave) return;
    try {
      if (socle) {
        await updateSocle.mutateAsync({ habitId: socle.habitId, input: { name: name.trim(), required, timesPerWeek } });
      } else {
        await addSocle.mutateAsync({ name: name.trim(), required, timesPerWeek });
      }
      onClose();
    } catch {
      Alert.alert(L().common.error, L().accueil.socleSheet.failed);
    }
  }

  return (
    <KeyboardModal transparent animationType="slide" visible={open} onRequestClose={onClose}>
      <Pressable style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]} onPress={onClose} />
      <KeyboardSheet
        style={[
          styles.sheet,
          {
            backgroundColor: theme.colors.surfaceRaised,
            borderTopLeftRadius: theme.rounded.lg,
            borderTopRightRadius: theme.rounded.lg,
          },
        ]}
      >
        <DismissKeyboardView>
          <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>
            {socle ? L().accueil.socleSheet.editTitle : L().accueil.socleSheet.newTitle}
          </Text>
          <TextField
            value={name}
            onChangeText={setName}
            placeholder={L().accueil.socleSheet.placeholder}
            placeholderTextColor={theme.colors.inkDisabled}
            accessibilityLabel={L().accueil.socleSheet.nameLabel}
            autoFocus
            maxLength={100}
            returnKeyType="done"
            onSubmitEditing={() => void onSave()}
            style={[
              styles.input,
              {
                borderColor: theme.colors.borderHairline,
                borderRadius: theme.rounded.md,
                color: theme.colors.inkPrimary,
              },
            ]}
          />
          <View style={styles.choices} accessibilityRole="radiogroup">
            {[
              { value: true, label: L().accueil.socleSheet.required, hint: L().accueil.socleSheet.requiredHint },
              { value: false, label: L().accueil.socleSheet.secondary, hint: L().accueil.socleSheet.secondaryHint },
            ].map((choice) => {
              const selected = required === choice.value;
              return (
                <Pressable
                  key={choice.label}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityHint={choice.hint}
                  onPress={() => setRequired(choice.value)}
                  style={[
                    styles.choice,
                    { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md },
                    selected && { backgroundColor: theme.colors.accent, borderColor: theme.colors.accent },
                  ]}
                >
                  <Text
                    style={[
                      styles.choiceLabel,
                      { color: selected ? theme.colors.accentForeground : theme.colors.inkPrimary },
                    ]}
                  >
                    {choice.label}
                  </Text>
                  <Text
                    style={[
                      styles.choiceHint,
                      { color: selected ? theme.colors.accentForeground : theme.colors.inkSecondary },
                    ]}
                  >
                    {choice.hint}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={[styles.freqLabel, { color: theme.colors.inkSecondary }]}>
            {L().accueil.socleSheet.frequency}
          </Text>
          <View style={styles.freqs}>
            {frequencies().map((choice) => {
              const selected = timesPerWeek === choice.value;
              return (
                <Pressable
                  key={choice.label}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => setTimesPerWeek(choice.value)}
                  style={[
                    styles.freq,
                    selected
                      ? { backgroundColor: theme.colors.accent, borderColor: theme.colors.accent }
                      : { borderColor: theme.colors.borderHairline },
                  ]}
                >
                  <Text style={{ color: selected ? theme.colors.accentForeground : theme.colors.inkPrimary }}>
                    {choice.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={!canSave}
            style={[
              styles.save,
              { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md },
              !canSave && styles.disabled,
            ]}
            onPress={() => void onSave()}
          >
            <Text style={[styles.saveText, { color: theme.colors.accentForeground }]}>
              {socle
                ? L().common.save
                : addSocle.isPending
                  ? L().accueil.socleSheet.adding
                  : L().accueil.socleSheet.add}
            </Text>
          </Pressable>
        </DismissKeyboardView>
      </KeyboardSheet>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1 },
  sheet: { padding: 24, paddingBottom: 40 },
  title: { fontSize: 18, fontWeight: '600', marginBottom: 16 },
  input: { borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, marginBottom: 12 },
  choices: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  choice: { flex: 1, borderWidth: 1, padding: 12, gap: 2 },
  choiceLabel: { fontSize: 15, fontWeight: '600' },
  choiceHint: { fontSize: 12 },
  save: { paddingVertical: 12, alignItems: 'center' },
  freqLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1, marginBottom: 8 },
  freqs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  freq: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 12, minHeight: 36, justifyContent: 'center' },
  disabled: { opacity: 0.6 },
  saveText: { fontWeight: '500' },
});
