import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import type { MealType } from '@nexus/types';
import { useCreateMealEntry } from '../../hooks/useNutrition';
import { guessMealType, parseMacro } from '../../lib/nutrition';
import { todayDateKey } from '../../lib/format';
import { useTheme } from '../../theme/useTheme';
import { EntryFields } from './EntryFields';
import { L } from '../../i18n';

// Story 6.6 AC5 / Story 6.7 AC5: the offline fallback for logging nutrition
// when the ingredient database (PC-hosted) is unreachable — plain fields,
// no lookup, calls POST /nutrition/entries directly like HabitFormModal does
// for habits. No offline queueing here (that's Epic 10); a failed submit
// just surfaces an alert so the user can retry once reconnected.
export function ManualEntryForm({
  onAdded,
  defaultMealType,
  date,
}: {
  onAdded?: () => void;
  defaultMealType?: MealType;
  date?: string;
}) {
  const theme = useTheme();
  const [food, setFood] = useState('');
  const [calories, setCalories] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [quantity, setQuantity] = useState('100');
  const [unit, setUnit] = useState('g');
  const [mealType, setMealType] = useState<MealType>(defaultMealType ?? guessMealType());
  const createEntry = useCreateMealEntry();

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

  async function onSubmit(): Promise<void> {
    if (
      createEntry.isPending ||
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
      await createEntry.mutateAsync({
        date: date ?? todayDateKey(),
        mealType,
        food: food.trim(),
        calories: parsedCalories,
        protein: parsedProtein,
        carbs: parsedCarbs,
        fat: parsedFat,
        quantity: parsedQuantity,
        unit: unit.trim() || 'g',
      });
      setFood('');
      setCalories('');
      setProtein('');
      setCarbs('');
      setFat('');
      setQuantity('100');
      setUnit('g');
      onAdded?.();
    } catch {
      Alert.alert(L().repas.search.error, L().repas.entry.saveFailed);
    }
  }

  return (
    <View style={[styles.container, { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md }]}>
      <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().repas.entry.manual}</Text>

      <EntryFields
        fields={{
          food: [food, setFood],
          quantity: [quantity, setQuantity],
          unit: [unit, setUnit],
          calories: [calories, setCalories],
          protein: [protein, setProtein],
          carbs: [carbs, setCarbs],
          fat: [fat, setFat],
        }}
        mealType={mealType}
        onMealType={setMealType}
        foodPlaceholder={L().repas.entry.foodExample}
      />

      <Pressable
        accessibilityRole="button"
        disabled={createEntry.isPending || !isValid}
        style={[
          styles.submitButton,
          { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md },
          (createEntry.isPending || !isValid) && styles.submitButtonDisabled,
        ]}
        onPress={onSubmit}
      >
        <Text style={[styles.submitButtonText, { color: theme.colors.accentForeground }]}>
          {createEntry.isPending ? L().common.saving : L().repas.picker.add}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    borderWidth: 1,
    marginHorizontal: 16,
    marginBottom: 16,
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 12,
  },
  submitButton: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitButtonText: {
    fontWeight: '500',
  },
});
