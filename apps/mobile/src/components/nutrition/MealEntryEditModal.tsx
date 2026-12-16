import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';
import { KeyboardModal } from '../ui/Keyboard';
import { KeyboardSheet } from '../ui/Keyboard';
import type { MealEntry, MealType } from '@nexus/types';
import { useDeleteMealEntry, useUpdateMealEntry } from '../../hooks/useNutrition';
import { guessMealType, parseMacro, scaleMacros, type Macros } from '../../lib/nutrition';
import { DismissKeyboardView } from '../ui/DismissKeyboardView';
import { DateField } from '../ui/DateField';
import { useTheme } from '../../theme/useTheme';
import { EntryFields } from './EntryFields';
import { L } from '../../i18n';

export function MealEntryEditModal({
  open,
  entry,
  onClose,
}: {
  open: boolean;
  entry: MealEntry | undefined;
  onClose: () => void;
}) {
  const theme = useTheme();
  const updateEntry = useUpdateMealEntry();
  const deleteEntry = useDeleteMealEntry();
  const isSubmitting = updateEntry.isPending || deleteEntry.isPending;

  const [food, setFood] = useState('');
  const [calories, setCalories] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [quantity, setQuantity] = useState('100');
  const [unit, setUnit] = useState('g');
  const [mealType, setMealType] = useState<MealType>(guessMealType());
  // Mel, 2026-11-30: when it was eaten, "HH:mm".
  const [time, setTime] = useState('');
  // The macros follow the quantity, never the reverse: they're rescaled from
  // this per-unit density (kept at full precision — rescaling the displayed,
  // rounded values keystroke by keystroke, "1" → "15" → "150", would drift).
  // Editing a macro by hand updates its density for the next quantity change.
  const perUnit = useRef<Macros | null>(null);

  useEffect(() => {
    if (!open || !entry) {
      return;
    }
    perUnit.current =
      entry.quantity > 0
        ? {
            calories: entry.calories / entry.quantity,
            protein: entry.protein / entry.quantity,
            carbs: entry.carbs / entry.quantity,
            fat: entry.fat / entry.quantity,
          }
        : null;
    setFood(entry.food);
    setCalories(String(entry.calories));
    setProtein(String(entry.protein));
    setCarbs(String(entry.carbs));
    setFat(String(entry.fat));
    setQuantity(String(entry.quantity));
    setUnit(entry.unit);
    setMealType(entry.mealType);
    setTime(entry.time ?? '');
  }, [open, entry]);

  const parsedCalories = parseMacro(calories);
  const parsedProtein = parseMacro(protein);
  const parsedCarbs = parseMacro(carbs);
  const parsedFat = parseMacro(fat);
  const parsedQuantity = parseMacro(quantity);
  const isValid =
    food.trim().length > 0 &&
    parsedCalories !== null &&
    parsedProtein !== null &&
    parsedCarbs !== null &&
    parsedFat !== null &&
    parsedQuantity !== null &&
    parsedQuantity > 0;

  function onQuantityChange(text: string): void {
    setQuantity(text);
    const next = parseMacro(text);
    // A blank or zero quantity mid-typing leaves the macros as they are.
    if (!perUnit.current || next === null || next <= 0) {
      return;
    }
    const scaled = scaleMacros(perUnit.current, next);
    setCalories(String(scaled.calories));
    setProtein(String(scaled.protein));
    setCarbs(String(scaled.carbs));
    setFat(String(scaled.fat));
  }

  function macroField(key: keyof Macros, value: string, set: (text: string) => void): [string, (text: string) => void] {
    return [
      value,
      (text) => {
        set(text);
        const typed = parseMacro(text);
        if (perUnit.current && typed !== null && parsedQuantity !== null && parsedQuantity > 0) {
          perUnit.current = { ...perUnit.current, [key]: typed / parsedQuantity };
        }
      },
    ];
  }

  async function onSave(): Promise<void> {
    if (
      !entry ||
      isSubmitting ||
      !isValid ||
      parsedCalories === null ||
      parsedProtein === null ||
      parsedCarbs === null ||
      parsedFat === null ||
      parsedQuantity === null
    ) {
      return;
    }
    try {
      await updateEntry.mutateAsync({
        id: entry.id,
        date: entry.date,
        mealType,
        food: food.trim(),
        calories: parsedCalories,
        protein: parsedProtein,
        carbs: parsedCarbs,
        fat: parsedFat,
        quantity: parsedQuantity,
        unit: unit.trim() || 'g',
        ...(time ? { time } : {}),
      });
      onClose();
    } catch {
      Alert.alert(L().repas.search.error, L().repas.entry.editFailed);
    }
  }

  function onDelete(): void {
    if (!entry || isSubmitting) {
      return;
    }
    Alert.alert(L().repas.entry.deleteAsk, L().repas.entry.irreversible, [
      { text: L().common.cancel, style: 'cancel' },
      {
        text: L().common.delete,
        style: 'destructive',
        onPress: () => {
          deleteEntry.mutate(
            { id: entry.id, date: entry.date },
            {
              onSuccess: onClose,
              onError: () => {
                Alert.alert(L().repas.search.error, L().repas.entry.deleteFailed);
              },
            },
          );
        },
      },
    ]);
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
          <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().repas.entry.title}</Text>

          <EntryFields
            fields={{
              food: [food, setFood],
              quantity: [quantity, onQuantityChange],
              unit: [unit, setUnit],
              calories: macroField('calories', calories, setCalories),
              protein: macroField('protein', protein, setProtein),
              carbs: macroField('carbs', carbs, setCarbs),
              fat: macroField('fat', fat, setFat),
            }}
            mealType={mealType}
            onMealType={setMealType}
          />

          <DateField label={L().repas.entry.time} value={time} onChange={setTime} mode="time" />

          <Pressable
            accessibilityRole="button"
            disabled={isSubmitting || !isValid}
            style={[
              styles.saveButton,
              { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md },
              (isSubmitting || !isValid) && styles.saveButtonDisabled,
            ]}
            onPress={onSave}
          >
            <Text style={[styles.saveButtonText, { color: theme.colors.accentForeground }]}>
              {updateEntry.isPending ? L().common.saving : L().common.save}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={isSubmitting}
            style={[styles.deleteButton, { borderRadius: theme.rounded.md }]}
            onPress={onDelete}
          >
            <Text style={[styles.deleteButtonText, { color: theme.colors.danger }]}>
              {deleteEntry.isPending ? L().repas.entry.deleting : L().common.delete}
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
  deleteButton: {
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  deleteButtonText: {
    fontWeight: '500',
  },
});
