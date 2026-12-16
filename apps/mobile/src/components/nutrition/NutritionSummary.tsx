import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { EnergyDay, NutritionTargets } from '@nexus/types';
import { calorieBudget, exerciseAdjustedTargets, gauge } from '../../lib/nutrition-summary';
import { formatNumber } from '../../lib/display';
import { Ring } from '../ui/Ring';
import { MacroGauge } from '../ui/MacroGauge';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Santé → Nutrition summary (Story 15.5, key-screens-1): the calorie ring
// (80 / 9) with the kcal left, the three macro gauges, and the
// MyFitnessPal-style equation "Objectif − Aliments + Exercice = Restant"
// (7db6318). Same maths as the Accueil Calories tile.
export function NutritionSummary({
  totals,
  targets,
  exerciseKcal,
  exerciseSource,
  restingKcal = null,
  onEditTargets,
}: {
  totals: { calories: number; protein: number; carbs: number; fat: number };
  targets: NutritionTargets | null;
  exerciseKcal: number;
  exerciseSource: EnergyDay['activitySource'] | null;
  // The resting metabolism: past the goal is orange under it + the activity.
  restingKcal?: number | null;
  onEditTargets: () => void;
}) {
  const theme = useTheme();
  const card = [styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }];

  if (!targets) {
    return (
      <Pressable accessibilityRole="button" style={card} onPress={onEditTargets}>
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>
          {formatNumber(totals.calories)} kcal aujourd'hui
        </Text>
        <Text style={[styles.meta, { color: theme.colors.accentText }]}>
          Définis tes objectifs pour voir ce qu'il te reste (calories, protéines, glucides, lipides).
        </Text>
      </Pressable>
    );
  }

  const calories = calorieBudget(targets.calories, totals.calories, exerciseKcal, restingKcal);
  // Exercise raises the macro goals in the same proportion as the calories.
  const adjusted = exerciseAdjustedTargets(targets, exerciseKcal);
  const bonusPercent = Math.round((adjusted.factor - 1) * 100);
  const macros = [
    {
      label: L().common.nutrients.protein,
      gauge: gauge(totals.protein, adjusted.protein),
      color: theme.colors.series1,
    },
    { label: L().common.nutrients.carbs, gauge: gauge(totals.carbs, adjusted.carbs), color: theme.colors.series2 },
    { label: L().common.nutrients.fat, gauge: gauge(totals.fat, adjusted.fat), color: theme.colors.series3 },
  ];
  const over = calories.over;
  // Orange: part of the deficit eaten; red: past maintenance (Mel, 2026-10-04).
  const overColor = calories.level === 'deficit-eaten' ? theme.colors.caution : theme.colors.danger;
  // Yellow text reads badly on a light card: the darker gold for the figures.
  const overText = calories.level === 'deficit-eaten' ? theme.colors.warning : theme.colors.danger;
  const left = formatNumber(Math.abs(calories.remaining));
  const source =
    exerciseSource === 'steps'
      ? L().repas.summary.fromSteps
      : exerciseSource === 'workouts'
        ? L().repas.summary.fromWorkouts
        : '';
  const spoken = [
    over ? L().repas.summary.spokenOver(left) : L().repas.summary.spokenLeft(left),
    L().repas.summary.spokenEquation(
      formatNumber(calories.goal),
      formatNumber(totals.calories),
      formatNumber(calories.exercise),
    ),
    ...macros.map((macro) =>
      L().repas.summary.spokenMacro(macro.label, formatNumber(macro.gauge.eaten), formatNumber(macro.gauge.goal)),
    ),
  ].join('. ');

  return (
    <View style={card}>
      <View accessible accessibilityLabel={spoken} style={styles.top}>
        <Ring
          size={80}
          stroke={9}
          ratio={calories.ratio}
          color={over ? overColor : theme.colors.accent}
          track={theme.colors.surfaceOverlay}
        >
          <Text style={[styles.ringValue, { color: over ? overText : theme.colors.inkPrimary }]}>{left}</Text>
          <Text style={[styles.ringLabel, { color: theme.colors.inkSecondary }]}>
            {over ? L().repas.widget.over : L().repas.widget.left}
          </Text>
        </Ring>
        <View style={styles.gauges}>
          {macros.map((macro) => (
            <MacroGauge
              key={macro.label}
              label={macro.label}
              gauge={macro.gauge}
              color={macro.color}
              track={theme.colors.surfaceOverlay}
            />
          ))}
        </View>
      </View>
      <Text style={[styles.equation, { color: theme.colors.inkSecondary }]} importantForAccessibility="no">
        {L().repas.summary.equation(
          formatNumber(calories.goal),
          formatNumber(totals.calories),
          formatNumber(calories.exercise),
        )}
        {source} ={' '}
        <Text style={{ color: over ? overText : theme.colors.inkPrimary, fontWeight: '700' }}>
          {formatNumber(calories.remaining)}
        </Text>
      </Text>
      {calories.maintenance !== null && over ? (
        <Text style={[styles.meta, { color: overText }]}>
          {calories.level === 'deficit-eaten'
            ? L().repas.summary.deficitEaten(
                formatNumber(calories.maintenance - totals.calories),
                formatNumber(calories.maintenance),
              )
            : L().repas.summary.surplus(
                formatNumber(calories.maintenance),
                formatNumber(totals.calories - calories.maintenance),
              )}
        </Text>
      ) : null}
      {bonusPercent > 0 ? (
        <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{L().repas.summary.bonus(bonusPercent)}</Text>
      ) : null}
      <Pressable accessibilityRole="button" style={styles.edit} onPress={onEditTargets}>
        <Text style={[styles.meta, { color: theme.colors.accentText }]}>{L().repas.summary.editTargets}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 12,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  ringValue: {
    fontSize: 13,
    fontWeight: '800',
  },
  ringLabel: {
    fontSize: 10,
  },
  gauges: {
    flex: 1,
    gap: 8,
  },
  equation: {
    fontSize: 12,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
  },
  meta: {
    fontSize: 13,
  },
  edit: {
    minHeight: 48,
    justifyContent: 'center',
  },
});
