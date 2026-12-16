import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import { KeyboardModal } from '../ui/Keyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MealType, Recipe } from '@nexus/types';
import { useLogRecipe } from '../../hooks/useRecipes';
import { newId } from '../../offline/id';
import { mealTypeLabel, MEAL_TYPE_ORDER, guessMealType } from '../../lib/nutrition';
import { todayDateKey } from '../../lib/format';
import { useKeyboardOverlap } from '../ui/useKeyboardOverlap';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Epic 14 — add N portions of a recipe to today's meal.
export function RecipePortionsSheet({
  recipe,
  onClose,
  onAdded,
  defaultMealType,
  date,
}: {
  recipe: Recipe | null;
  defaultMealType?: MealType;
  // The day shown in Nutrition (Mel, 2026-09-26: days can be browsed).
  date?: string;
  onClose: () => void;
  onAdded: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardOverlap();
  const [portions, setPortions] = useState('1');
  const [mealType, setMealType] = useState<MealType>(defaultMealType ?? guessMealType());
  const [error, setError] = useState<string | null>(null);
  const logRecipe = useLogRecipe();
  // New key each time the sheet opens on a recipe: a tap retried after a
  // lost reply is recognised by the PC instead of logging the meal twice.
  const idempotencyKey = useRef(newId());

  useEffect(() => {
    if (recipe) {
      idempotencyKey.current = newId();
      setPortions('1');
      setMealType(defaultMealType ?? guessMealType());
      setError(null);
    }
  }, [recipe, defaultMealType]);

  if (!recipe) {
    return null;
  }
  const parsed = Number(portions.replace(',', '.'));
  const valid = Number.isFinite(parsed) && parsed > 0 && parsed <= 50;
  const kcal = valid ? Math.round(recipe.perPortion.calories * parsed) : 0;

  async function add(): Promise<void> {
    if (!valid || !recipe || logRecipe.isPending) {
      return;
    }
    try {
      await logRecipe.mutateAsync({
        id: recipe.id,
        recipe,
        input: { date: date ?? todayDateKey(), mealType, portions: parsed, idempotencyKey: idempotencyKey.current },
      });
      onAdded();
    } catch {
      setError(L().repas.search.addFailed);
    }
  }

  return (
    <KeyboardModal transparent animationType="slide" visible onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}
        accessibilityRole="button"
        accessibilityLabel={L().common.close}
        onPress={onClose}
      />
      <View
        ref={keyboard.ref}
        style={[
          styles.sheet,
          {
            backgroundColor: theme.colors.surfaceRaised,
            paddingBottom: (keyboard.overlap > 0 ? keyboard.overlap : insets.bottom) + 16,
          },
        ]}
      >
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{recipe.name}</Text>
        <Text style={[styles.text, { color: theme.colors.inkSecondary }]}>
          {L().repas.labels.perPortion(
            Math.round(recipe.perPortion.calories),
            L().common.macroLine(recipe.perPortion.protein, recipe.perPortion.carbs, recipe.perPortion.fat),
            recipe.portions,
          )}
        </Text>
        <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().repas.portions.label}</Text>
        <TextField
          accessibilityLabel={L().repas.portions.count}
          value={portions}
          onChangeText={(text) => {
            setPortions(text);
            setError(null);
          }}
          keyboardType="decimal-pad"
          style={[styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }]}
        />
        <Text style={[styles.text, { color: theme.colors.inkPrimary }]}>
          {valid ? `${kcal} kcal` : L().repas.portions.invalid}
        </Text>
        <View style={styles.meals}>
          {MEAL_TYPE_ORDER.map((type) => {
            const selected = type === mealType;
            return (
              <Pressable
                key={type}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                style={[
                  styles.meal,
                  { borderColor: selected ? theme.colors.accent : theme.colors.borderHairline },
                  selected && { backgroundColor: theme.colors.accent },
                ]}
                onPress={() => setMealType(type)}
              >
                <Text style={{ color: selected ? theme.colors.accentForeground : theme.colors.inkPrimary }}>
                  {mealTypeLabel(type)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {error ? <Text style={[styles.text, { color: theme.colors.danger }]}>{error}</Text> : null}
        <Pressable
          accessibilityRole="button"
          disabled={!valid || logRecipe.isPending}
          style={[
            styles.save,
            { backgroundColor: theme.colors.accent },
            (!valid || logRecipe.isPending) && styles.disabled,
          ]}
          onPress={() => void add()}
        >
          <Text style={[styles.saveText, { color: theme.colors.accentForeground }]}>
            {logRecipe.isPending ? L().repas.portions.adding : L().repas.portions.addTo(mealTypeLabel(mealType))}
          </Text>
        </Pressable>
      </View>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1 },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 16, paddingTop: 16, gap: 8 },
  title: { fontSize: 18, fontWeight: '600' },
  text: { fontSize: 14 },
  label: { fontSize: 12, fontWeight: '500', letterSpacing: 0.5, marginTop: 4 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 16 },
  meals: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  meal: { minHeight: 44, borderWidth: 1, borderRadius: 22, paddingHorizontal: 14, justifyContent: 'center' },
  save: { minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  saveText: { fontSize: 16, fontWeight: '600' },
  disabled: { opacity: 0.5 },
});
