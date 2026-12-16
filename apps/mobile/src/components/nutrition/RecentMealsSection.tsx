import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { MealType, type MealEntry } from '@nexus/types';
import { useCreateMealEntry } from '../../hooks/useNutrition';
import { listMealsBefore } from '../../offline/meals-repo';
import { mealTypeLabel, MEAL_TYPE_ORDER, guessMealType } from '../../lib/nutrition';
import { formatQuantity, formatNumber, shortDayLabel } from '../../lib/display';
import { addDaysKey } from '../../lib/week';
import { todayDateKey } from '../../lib/format';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

const DAYS = 14;
const MAX_ITEMS = 8;

const sameFood = (a: MealEntry, b: MealEntry) =>
  a.food.trim().toLocaleLowerCase('fr') === b.food.trim().toLocaleLowerCase('fr') &&
  a.quantity === b.quantity &&
  a.unit === b.unit;

// Mel, 2026-10-17 — « réentrer une dernière entrée, genre un aliment ou plat
// de la veille »: the meals of the day before (whole, in one tap) and the
// last foods of the two weeks before, added again to the day shown — to the
// meal picked above (guessed from the time of day; changed in a tap, or later
// by touching the entry).
export function RecentMealsSection({ date }: { date: string }) {
  const theme = useTheme();
  const create = useCreateMealEntry();
  const [mealType, setMealType] = useState<MealType>(guessMealType());
  // What was just added (a ✓ for a moment).
  const [added, setAdded] = useState<string | null>(null);
  const { data: recent = [] } = useQuery({
    queryKey: ['nutrition', 'recent', date],
    queryFn: () => listMealsBefore(date, DAYS),
  });

  useEffect(() => {
    if (!added) return undefined;
    const timer = setTimeout(() => setAdded(null), 1_500);
    return () => clearTimeout(timer);
  }, [added]);

  const dayBefore = addDaysKey(date, -1);
  const dayLabel = (key: string) =>
    key === addDaysKey(todayDateKey(), -1) ? L().repas.recent.yesterday : L().repas.recent.ofDay(shortDayLabel(key));
  // The whole meals of the day before (two foods or more: one is in the list below).
  const wholeMeals = MEAL_TYPE_ORDER.map((type) => ({
    type,
    entries: recent.filter((entry) => entry.date === dayBefore && entry.mealType === type),
  })).filter((meal) => meal.entries.length >= 2);
  const items: MealEntry[] = [];
  for (const entry of recent) {
    if (!items.some((item) => sameFood(item, entry))) items.push(entry);
    if (items.length >= MAX_ITEMS) break;
  }

  if (recent.length === 0) return null;

  async function addAgain(entries: MealEntry[], key: string): Promise<void> {
    for (const entry of entries) {
      await create.mutateAsync({
        date,
        mealType,
        food: entry.food,
        calories: entry.calories,
        protein: entry.protein,
        carbs: entry.carbs,
        fat: entry.fat,
        quantity: entry.quantity,
        unit: entry.unit,
        estimated: entry.estimated,
      });
    }
    setAdded(key);
  }

  const row = (key: string, label: string, meta: string, entries: MealEntry[], accessibilityLabel: string) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={create.isPending}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: theme.colors.borderHairline },
        pressed && styles.pressed,
      ]}
      onPress={() => void addAgain(entries, key)}
    >
      <View style={styles.texts}>
        <Text style={[styles.name, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
          {label}
        </Text>
        <Text style={[styles.meta, { color: theme.colors.inkSecondary }]} numberOfLines={1}>
          {meta}
        </Text>
      </View>
      {added === key ? (
        <Icon name="check" size={18} color={theme.colors.accentText} />
      ) : (
        <Icon name="plus" size={18} color={theme.colors.accentText} />
      )}
    </Pressable>
  );

  return (
    <View style={styles.section}>
      <Text style={[styles.title, { color: theme.colors.inkSecondary }]}>{L().repas.recent.title}</Text>
      <View style={styles.chips}>
        {MEAL_TYPE_ORDER.map((type) => {
          const on = type === mealType;
          return (
            <Pressable
              key={type}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={L().repas.recent.addTo(mealTypeLabel(type))}
              style={[
                styles.chip,
                { borderColor: on ? theme.colors.accent : theme.colors.borderHairline },
                on && { backgroundColor: theme.colors.accent },
              ]}
              onPress={() => setMealType(type)}
            >
              <Text style={[styles.chipText, { color: on ? theme.colors.accentForeground : theme.colors.inkPrimary }]}>
                {mealTypeLabel(type)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {wholeMeals.map((meal) => {
        const kcal = meal.entries.reduce((sum, entry) => sum + entry.calories, 0);
        const label = L().repas.recent.wholeMeal(mealTypeLabel(meal.type), dayLabel(dayBefore));
        return row(
          `meal-${meal.type}`,
          label,
          `${meal.entries.map((entry) => entry.food).join(', ')} · ${formatNumber(kcal)} kcal`,
          meal.entries,
          L().repas.a11y.meal(label, meal.entries.length, formatNumber(kcal)),
        );
      })}
      {items.map((entry) =>
        row(
          entry.id,
          entry.food,
          `${formatQuantity(entry.quantity, entry.unit)} · ${formatNumber(entry.calories)} kcal · ${shortDayLabel(entry.date)}`,
          [entry],
          L().repas.a11y.food(entry.food, formatQuantity(entry.quantity, entry.unit), formatNumber(entry.calories)),
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginHorizontal: 16, marginTop: 4, marginBottom: 16 },
  title: { fontSize: 11, fontWeight: '700', letterSpacing: 1.32, marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, minHeight: 34, justifyContent: 'center' },
  chipText: { fontSize: 13, fontWeight: '600' },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 1 },
  pressed: { opacity: 0.7 },
  texts: { flex: 1 },
  name: { fontSize: 14 },
  meta: { fontSize: 12, marginTop: 1 },
});
