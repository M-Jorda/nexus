import { MealType, type MealEntry } from '@nexus/types';
import { createMeal, deleteMeal, listMealsOn, updateMeal } from '../offline/meals-repo';
import { copyRows } from '../offline/restore';
import {
  addDays,
  changeOp,
  createOp,
  dayName,
  DAY,
  deleteOp,
  list,
  num,
  NUMBER,
  STRING,
  text,
  type AssistantItem,
  type AssistantProvider,
} from '../assistant/kit';
import { L } from '../i18n';
import { mealTypeLabel } from '../lib/nutrition';

// Mel, 2026-11-04 — Repas for the assistant (« les repas à la voix », in
// NEXUS Alpha): yesterday's and today's meals to change, and what was eaten,
// one line per food with the AI's estimate.

// For the AI (the prompt is in French).
const MEAL_WORD: Record<MealType, string> = {
  [MealType.BREAKFAST]: 'petit-déjeuner',
  [MealType.LUNCH]: 'déjeuner',
  [MealType.DINNER]: 'dîner',
  [MealType.SNACK]: 'collation',
};

const mealName = (type: MealType): string => mealTypeLabel(type).toLowerCase();

function mealItem(meal: MealEntry): AssistantItem {
  const label = L().assistant.item.meal(meal.food, dayName(meal.date));
  return {
    label,
    change: (change) => {
      const action = text(change.action, 10);
      if (action === 'delete') {
        return deleteOp(
          label,
          () => copyRows('meal_entries', [meal.id]),
          () => deleteMeal(meal.id),
        );
      }
      if (action !== 'update') return null;
      const before = {
        date: meal.date,
        mealType: meal.mealType,
        food: meal.food,
        calories: meal.calories,
        protein: meal.protein,
        carbs: meal.carbs,
        fat: meal.fat,
        quantity: meal.quantity,
        unit: meal.unit,
      };
      const food = text(change.food, 120) || meal.food;
      const quantity = num(change.quantity, 5_000);
      const calories = num(change.calories, 3_000);
      // A new quantity alone scales the values (same food, more or less of it).
      const ratio = quantity && !calories && meal.quantity > 0 ? quantity / meal.quantity : 1;
      const next = {
        ...before,
        food,
        quantity: quantity ?? meal.quantity,
        calories: Math.round(calories ?? meal.calories * ratio),
        protein: Math.round(meal.protein * ratio * 10) / 10,
        carbs: Math.round(meal.carbs * ratio * 10) / 10,
        fat: Math.round(meal.fat * ratio * 10) / 10,
      };
      if (food === meal.food && next.quantity === meal.quantity && next.calories === meal.calories) return null;
      return changeOp(
        label,
        () => updateMeal(meal.id, next),
        L().assistant.made.mealChanged(food, next.calories),
        () => updateMeal(meal.id, before),
      );
    },
  };
}

export const mealsAssistant: AssistantProvider = {
  feature: 'repas',
  schema: {
    meals: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          date: STRING,
          mealType: { type: 'STRING', enum: Object.values(MealType) },
          food: STRING,
          quantity: NUMBER,
          unit: STRING,
          calories: NUMBER,
          protein: NUMBER,
          carbs: NUMBER,
          fat: NUMBER,
        },
        required: ['date', 'mealType', 'food', 'quantity', 'unit', 'calories', 'protein', 'carbs', 'fat'],
      },
    },
  },
  changeFields: { food: STRING, quantity: NUMBER, calories: NUMBER },
  read: async ({ today, ref }) => {
    const [yesterday, todays] = await Promise.all([
      listMealsOn(addDays(today, -1)).catch(() => [] as MealEntry[]),
      listMealsOn(today).catch(() => [] as MealEntry[]),
    ]);
    return {
      lines: [
        "\nRepas d'hier et d'aujourd'hui (ref | date | repas | aliment | quantité | kcal) :",
        [...yesterday, ...todays]
          .map(
            (meal) =>
              `${ref('M', mealItem(meal))} | ${meal.date} | ${MEAL_WORD[meal.mealType]} | ${meal.food} | ${meal.quantity} ${meal.unit} | ${meal.calories}`,
          )
          .join('\n') || '(aucun)',
      ],
    };
  },
  creates: (who) => [
    `- meals : ce que ${who} a mangé, UNE ligne par aliment, avec ton estimation réaliste : quantity et unit (g, ml, pièce…), calories, protein, carbs, fat pour CETTE quantité ; date (aujourd'hui par défaut) ; mealType selon le moment dit, sinon selon l'heure.`,
  ],
  changes: 'food, quantity, calories pour un repas',
  build: (answer, { today, skip }) => {
    const meals = list(answer.meals)
      .map((meal) => ({
        date: DAY.test(text(meal.date, 10)) ? text(meal.date, 10) : today,
        mealType: (Object.values(MealType) as string[]).includes(text(meal.mealType, 20))
          ? (text(meal.mealType, 20) as MealType)
          : MealType.SNACK,
        food: text(meal.food, 120),
        quantity: num(meal.quantity, 5_000) ?? 1,
        unit: text(meal.unit, 20) || 'portion',
        calories: num(meal.calories, 3_000),
        protein: num(meal.protein, 300) ?? 0,
        carbs: num(meal.carbs, 500) ?? 0,
        fat: num(meal.fat, 300) ?? 0,
      }))
      .filter((meal) => {
        const ok = meal.food !== '' && meal.calories !== null;
        if (!ok) skip();
        return ok;
      });
    if (meals.length === 0) return [];
    const total = Math.round(meals.reduce((sum, meal) => sum + meal.calories!, 0));
    const label = L().assistant.made.meals(
      mealName(meals[0]!.mealType),
      meals.map((meal) => meal.food).join(', '),
      total,
    );
    return [
      createOp(label, async () => {
        const ids: string[] = [];
        for (const meal of meals) {
          ids.push((await createMeal({ ...meal, calories: Math.round(meal.calories!) })).id);
        }
        return async () => {
          for (const id of ids) await deleteMeal(id);
        };
      }),
    ];
  },
};
