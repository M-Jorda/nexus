import { Q } from '@nozbe/watermelondb';
import { database } from '../offline/database';
import type { MealEntryModel } from '../offline/models/MealEntryModel';
import type { CoachWeek, CoachWeekPart } from '../features/coach-week';

// The coach's week: the days with meals, the calories of each.
export async function mealsCoachWeek(week: CoachWeek): Promise<CoachWeekPart> {
  const meals = await database
    .get<MealEntryModel>('meal_entries')
    .query(Q.where('deleted', Q.notEq(true)), Q.where('date', Q.oneOf(week.days)))
    .fetch();
  const mealDays = new Set(meals.map((meal) => meal.date));
  const calories = week.days
    .map((day) => {
      const total = meals.filter((meal) => meal.date === day).reduce((sum, meal) => sum + (meal.calories ?? 0), 0);
      return total > 0 ? `${day} ${Math.round(total)} kcal` : null;
    })
    .filter(Boolean);
  return {
    lines: [
      `Jours de repas saisis : ${mealDays.size}.`,
      `Calories par jour : ${calories.join(' ; ') || 'aucune saisie'}.`,
    ],
  };
}
