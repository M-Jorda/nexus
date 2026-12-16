import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { KeyboardModal } from '../ui/Keyboard';
import { KeyboardSheet } from '../ui/Keyboard';
import type { IngredientResult, MealType } from '@nexus/types';
import { useCreateMealEntry } from '../../hooks/useNutrition';
import { findFavorite, useFavoriteFoods, useToggleFavoriteFood } from '../../hooks/useFavoriteFoods';
import { Icon } from '../ui/Icon';
import { TextField } from '../ui/TextField';
import { mealTypeLabel, guessMealType } from '../../lib/nutrition';
import { todayDateKey } from '../../lib/format';
import { formatNumber } from '../../i18n/format';
import { DismissKeyboardView } from '../ui/DismissKeyboardView';
import { useTheme } from '../../theme/useTheme';
import { MealTypePicker, QuantityUnitFields } from './EntryFields';
import { foodEntry, portionsOf, usualPortion } from '../../nutrition/portions';
import { L } from '../../i18n';

// Shown after picking an ingredient from search (Story 6.7 AC1) or a scanned
// barcode hit (AC3) — lets the user set the actual quantity eaten and which
// meal to log it under, then posts the scaled totals (IngredientResult
// values are per 100g) via POST /nutrition/entries.
//
// Mel, 2026-11-12 — « 1 barre, 2 barres, 100 g » / « oignon : petit, moyen,
// gros, et 2 si je veux, sans tout peser »: the food's portions first (its
// serving, or the usual sizes of a fruit or vegetable), counted with − / +;
// grams still a tap away.
export function QuantitySheet({
  open,
  ingredient,
  onClose,
  onAdded,
  defaultMealType,
  date,
}: {
  // The day shown in Nutrition (Mel, 2026-09-26: days can be browsed).
  date?: string;
  open: boolean;
  ingredient: IngredientResult | null;
  // The meal the "+" was tapped on (Santé → Nutrition); else guessed by time.
  defaultMealType?: MealType;
  onClose: () => void;
  onAdded: () => void;
}) {
  const theme = useTheme();
  const [quantity, setQuantity] = useState('100');
  const [unit, setUnit] = useState('g');
  // The portion picked (its index), or grams.
  const [choice, setChoice] = useState<number | 'grams'>('grams');
  const [count, setCount] = useState('1');
  const [mealType, setMealType] = useState<MealType>(defaultMealType ?? guessMealType());
  const createEntry = useCreateMealEntry();
  // Mel, 2026-09-29: a searched or scanned food can be kept in favorites.
  const { data: favorites } = useFavoriteFoods();
  const toggleFavorite = useToggleFavoriteFood();

  const portions = ingredient ? portionsOf(ingredient) : [];

  useEffect(() => {
    if (!open) {
      return;
    }
    setQuantity('100');
    setUnit('g');
    setCount('1');
    const usual = ingredient ? usualPortion(ingredient) : undefined;
    const index = usual ? portionsOf(ingredient!).findIndex((portion) => portion.kind === usual.kind) : -1;
    setChoice(index >= 0 ? index : 'grams');
    setMealType(defaultMealType ?? guessMealType());
  }, [open, ingredient, defaultMealType]);

  if (!ingredient) {
    return null;
  }

  const favorite = findFavorite(favorites, ingredient);
  const portion = choice === 'grams' ? undefined : portions[choice];
  const parsedCount = Number(count.replace(',', '.')) || 0;
  const parsedQuantity = Number(quantity.replace(',', '.')) || 0;
  const entry = portion
    ? foodEntry(ingredient, parsedCount, portion.label, portion.grams)
    : foodEntry(ingredient, parsedQuantity, unit.trim() || 'g', 1);
  const canSubmit = !createEntry.isPending && entry.quantity > 0;
  const generic = portions.some((item) => item.kind !== 'serving');

  function step(delta: 1 | -1): void {
    const next = delta > 0 ? (parsedCount < 1 ? 1 : parsedCount + 1) : parsedCount > 1 ? parsedCount - 1 : 0.5;
    setCount(String(next));
  }

  async function onSubmit(): Promise<void> {
    if (!canSubmit || !ingredient) {
      return;
    }
    try {
      await createEntry.mutateAsync({ date: date ?? todayDateKey(), mealType, ...entry });
      onAdded();
    } catch {
      Alert.alert(L().repas.search.error, L().repas.search.addFailed);
    }
  }

  const chip = (key: string, label: string, on: boolean, onPress: () => void) => (
    <Pressable
      key={key}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      style={[
        styles.chip,
        { borderColor: on ? theme.colors.accent : theme.colors.borderHairline },
        on && { backgroundColor: theme.colors.accent },
      ]}
      onPress={onPress}
    >
      <Text style={[styles.chipText, { color: on ? theme.colors.accentForeground : theme.colors.inkPrimary }]}>
        {label}
      </Text>
    </Pressable>
  );

  const roundButton = (icon: 'plus' | 'minus', label: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={[styles.stepButton, { borderColor: theme.colors.accent }]}
      onPress={onPress}
    >
      <Icon name={icon} size={20} color={theme.colors.accentText} />
    </Pressable>
  );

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
          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{ingredient.name}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={favorite ? L().repas.recipes.unfavorite : L().repas.recipes.favorite}
              accessibilityState={{ selected: favorite !== undefined }}
              hitSlop={12}
              disabled={toggleFavorite.isPending}
              onPress={() =>
                toggleFavorite.mutate(
                  { food: ingredient, favorite },
                  { onError: () => Alert.alert(L().repas.search.error, L().repas.entry.favoriteFailed) },
                )
              }
            >
              <Icon
                name="star"
                size={22}
                color={favorite ? theme.colors.accent : theme.colors.inkSecondary}
                fill={favorite ? theme.colors.accent : undefined}
              />
            </Pressable>
          </View>
          <Text style={[styles.per100, { color: theme.colors.inkSecondary }]}>
            {L().repas.labels.per100(
              Math.round(ingredient.calories),
              L().common.macroLine(Math.round(ingredient.protein), Math.round(ingredient.carbs), Math.round(ingredient.fat)),
            )}
          </Text>

          {portions.length > 0 ? (
            <>
              <View style={styles.chips} accessibilityRole="radiogroup">
                {portions.map((item, index) =>
                  chip(
                    `${item.kind}-${index}`,
                    L().repas.portion.chip(item.label, formatNumber(item.grams, Number.isInteger(item.grams) ? 0 : 1)),
                    choice === index,
                    () => setChoice(index),
                  ),
                )}
                {chip('grams', L().repas.portion.grams, choice === 'grams', () => setChoice('grams'))}
              </View>
              {generic && portion ? (
                <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().repas.portion.usual}</Text>
              ) : null}
            </>
          ) : null}

          {portion ? (
            <View style={styles.stepper}>
              <Text style={[styles.stepLabel, { color: theme.colors.inkSecondary }]}>{L().repas.portion.count}</Text>
              {roundButton('minus', L().repas.portion.less, () => step(-1))}
              <TextField
                value={count}
                onChangeText={setCount}
                keyboardType="decimal-pad"
                accessibilityLabel={L().repas.portion.count}
                style={[
                  styles.countInput,
                  {
                    borderColor: theme.colors.borderHairline,
                    borderRadius: theme.rounded.md,
                    color: theme.colors.inkPrimary,
                  },
                ]}
                selectTextOnFocus
              />
              {roundButton('plus', L().repas.portion.more, () => step(1))}
            </View>
          ) : (
            <QuantityUnitFields quantity={[quantity, setQuantity]} unit={[unit, setUnit]} autoFocus={portions.length === 0} />
          )}

          <Text style={[styles.computed, { color: theme.colors.inkPrimary }]}>
            {portion ? `${formatNumber(Math.round(parsedCount * portion.grams))} g · ` : ''}
            {entry.calories} kcal · P {entry.protein}g · G {entry.carbs}g · L {entry.fat}g
          </Text>

          <MealTypePicker value={mealType} onChange={setMealType} />

          <Pressable
            accessibilityRole="button"
            disabled={!canSubmit}
            style={[
              styles.saveButton,
              { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md },
              !canSubmit && styles.saveButtonDisabled,
            ]}
            onPress={onSubmit}
          >
            <Text style={[styles.saveButtonText, { color: theme.colors.accentForeground }]}>
              {createEntry.isPending ? L().repas.portions.adding : L().repas.portions.addTo(mealTypeLabel(mealType))}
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
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 4,
  },
  title: {
    flex: 1,
    fontSize: 18,
    fontWeight: '600',
  },
  per100: {
    fontSize: 12,
    marginBottom: 16,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, minHeight: 36, justifyContent: 'center' },
  chipText: { fontSize: 14, fontWeight: '600' },
  hint: { fontSize: 12, marginBottom: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4, marginBottom: 12 },
  stepLabel: { flex: 1, fontSize: 13 },
  stepButton: {
    width: 40,
    height: 40,
    borderWidth: 1.5,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countInput: { width: 64, borderWidth: 1, paddingVertical: 8, fontSize: 17, fontWeight: '600', textAlign: 'center' },
  computed: {
    fontSize: 14,
    fontWeight: '500',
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
});
