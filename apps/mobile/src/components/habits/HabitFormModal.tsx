import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import { KeyboardModal } from '../ui/Keyboard';
import { KeyboardSheet } from '../ui/Keyboard';
import type { Habit } from '@nexus/types';
import { Frequency } from '@nexus/types';
import { useCreateHabit, useUpdateHabit } from '../../hooks/useHabits';
import { DismissKeyboardView } from '../ui/DismissKeyboardView';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Default value for the habit's own `colour` field (data, not UI chrome) —
// left untouched by the retheme pass per the brief's exclusion rule.
const DEFAULT_COLOUR = '#4F7FFA';
const DEFAULT_ICON = '✅';

export function HabitFormModal({ open, habit, onClose }: { open: boolean; habit?: Habit; onClose: () => void }) {
  const theme = useTheme();
  const [name, setName] = useState('');
  const [icon, setIcon] = useState(DEFAULT_ICON);
  const [colour, setColour] = useState(DEFAULT_COLOUR);
  const [frequency, setFrequency] = useState<Frequency>(Frequency.DAILY);
  const createHabit = useCreateHabit();
  const updateHabit = useUpdateHabit();
  const isSubmitting = createHabit.isPending || updateHabit.isPending;

  useEffect(() => {
    if (!open) {
      return;
    }
    setName(habit?.name ?? '');
    setIcon(habit?.icon ?? DEFAULT_ICON);
    setColour(habit?.colour ?? DEFAULT_COLOUR);
    setFrequency(habit?.frequency ?? Frequency.DAILY);
  }, [open, habit]);

  async function onSubmit(): Promise<void> {
    const trimmed = name.trim();
    if (isSubmitting || trimmed.length === 0) {
      return;
    }
    try {
      const input = { name: trimmed, icon, colour, frequency };
      if (habit) {
        await updateHabit.mutateAsync({ id: habit.id, ...input });
      } else {
        await createHabit.mutateAsync(input);
      }
      onClose();
    } catch {
      Alert.alert(L().cap.habits.error, L().cap.habits.saveFailed);
    }
  }

  return (
    <KeyboardModal transparent animationType="slide" visible={open} onRequestClose={onClose}>
      <Pressable style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]} onPress={onClose} />
      <KeyboardSheet
        style={[styles.sheet, { backgroundColor: theme.colors.surfaceRaised, borderTopLeftRadius: theme.rounded.lg, borderTopRightRadius: theme.rounded.lg }]}
      >
        <DismissKeyboardView>
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{habit ? L().cap.habits.edit : L().cap.habits.new}</Text>

        <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().cap.habits.name}</Text>
        <TextField
          value={name}
          onChangeText={setName}
          maxLength={100}
          style={[styles.input, { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md, color: theme.colors.inkPrimary }]}
          autoFocus
        />

        <View style={styles.row}>
          <View style={styles.flex1}>
            <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().cap.habits.icon}</Text>
            <TextField
              value={icon}
              onChangeText={setIcon}
              maxLength={8}
              style={[styles.input, { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md, color: theme.colors.inkPrimary }]}
            />
          </View>
          <View>
            <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().cap.habits.frequency}</Text>
            <View
              style={[styles.frequencyToggle, { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md }]}
              accessibilityRole="tablist"
            >
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: frequency === Frequency.DAILY }}
                onPress={() => setFrequency(Frequency.DAILY)}
                style={[styles.frequencyOption, frequency === Frequency.DAILY && { backgroundColor: theme.colors.accent }]}
              >
                <Text
                  style={[
                    styles.frequencyLabel,
                    { color: frequency === Frequency.DAILY ? theme.colors.accentForeground : theme.colors.inkPrimary },
                    frequency === Frequency.DAILY && styles.frequencyLabelActive,
                  ]}
                >
                  {L().cap.habits.dailyShort}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: frequency === Frequency.WEEKLY }}
                onPress={() => setFrequency(Frequency.WEEKLY)}
                style={[styles.frequencyOption, frequency === Frequency.WEEKLY && { backgroundColor: theme.colors.accent }]}
              >
                <Text
                  style={[
                    styles.frequencyLabel,
                    { color: frequency === Frequency.WEEKLY ? theme.colors.accentForeground : theme.colors.inkPrimary },
                    frequency === Frequency.WEEKLY && styles.frequencyLabelActive,
                  ]}
                >
                  {L().cap.habits.weeklyShort}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          disabled={isSubmitting || name.trim().length === 0}
          style={[
            styles.saveButton,
            { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md },
            (isSubmitting || name.trim().length === 0) && styles.saveButtonDisabled,
          ]}
          onPress={onSubmit}
        >
          <Text style={[styles.saveButtonText, { color: theme.colors.accentForeground }]}>
            {isSubmitting ? L().cap.habits.saving : L().cap.habits.save}
          </Text>
        </Pressable>
        </DismissKeyboardView>
      </KeyboardSheet>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
  },
  sheet: {
    padding: 24,
    paddingBottom: 40,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 16,
  },
  label: {
    fontSize: 13,
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    marginBottom: 16,
  },
  row: {
    flexDirection: 'row',
    gap: 16,
  },
  flex1: {
    flex: 1,
  },
  frequencyToggle: {
    flexDirection: 'row',
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 16,
  },
  frequencyOption: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  frequencyLabel: {
    fontSize: 13,
  },
  frequencyLabelActive: {
    fontWeight: '500',
  },
  saveButton: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  saveButtonText: {
    fontWeight: '500',
  },
});
