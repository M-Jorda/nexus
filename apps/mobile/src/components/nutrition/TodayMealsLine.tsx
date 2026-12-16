import { useRouter } from 'expo-router';
import { TodayLine } from '../accueil/TodayLine';
import { useNutritionLog } from '../../hooks/useNutrition';
import { useMe } from '../../hooks/useUser';
import { useEnergyEstimate } from '../../hooks/useWeight';
import { formatNumber } from '../../lib/display';
import { todayEnergyDay } from '../../lib/energy-days';
import { calorieBudget } from '../../lib/nutrition-summary';
import { restingKcal } from '../../lib/weight-goals';
import { todayDateKey } from '../../lib/format';
import { L } from '../../i18n';

// The Aujourd'hui card's meals line: eaten against the day's budget.
export function TodayMealsLine() {
  const router = useRouter();
  const today = todayDateKey();
  const log = useNutritionLog(today);
  const { data: me } = useMe();
  const eaten = log.data?.totals.calories ?? 0;
  const goal = me?.nutritionTargets?.calories ?? null;
  // Mel, 2026-11-03 — « le quota a juste augmenté »: the day's activity raises
  // it, as on the Calories tile and in Nutrition (goal + activity).
  const estimate = useEnergyEstimate({ enabled: true });
  const energyDay = todayEnergyDay(estimate.data, today);
  const budget =
    goal === null
      ? null
      : calorieBudget(
          goal,
          eaten,
          energyDay?.activityKcal ?? 0,
          restingKcal(me?.personalInfo, energyDay?.bmrKcal, estimate.data?.calibration?.factor),
        );
  return (
    <TodayLine
      icon="utensils"
      label={L().accueil.line.meals}
      text={`${formatNumber(Math.round(eaten))}${budget ? ` / ${formatNumber(Math.round(budget.budget))}` : ''} kcal${
        budget && budget.exercise > 0 ? L().accueil.line.activity(formatNumber(Math.round(budget.exercise))) : ''
      }`}
      onPress={() => router.push('/nutrition/ingredient-search')}
    />
  );
}
