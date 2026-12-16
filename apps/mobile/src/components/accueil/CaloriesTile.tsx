import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useNutritionLog } from '../../hooks/useNutrition';
import { useMe } from '../../hooks/useUser';
import { useEnergyEstimate } from '../../hooks/useWeight';
import { restingKcal } from '../../lib/weight-goals';
import { calorieBudget, exerciseAdjustedTargets, gauge } from '../../lib/nutrition-summary';
import { formatNumber } from '../../lib/display';
import { todayEnergyDay } from '../../lib/energy-days';
import { todayDateKey } from '../../lib/format';
import { Tile } from './Tile';
import { Ring } from '../ui/Ring';
import { MacroGauge } from '../ui/MacroGauge';
import { TileMessage } from './TileMessage';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Accueil → Calories (DESIGN.md v2): ring = remaining kcal, macro gauges.
// Same numbers as Santé → Nutrition (goal − food + exercise, macro goals
// raised by the exercise). Tapping adds a meal (DL-V2-15).
export function CaloriesTile() {
  const theme = useTheme();
  const router = useRouter();
  const today = todayDateKey();
  // Not gated on the PC: local (offline) meals count too, as in Nutrition.
  const log = useNutritionLog(today);
  const me = useMe();
  // Computed on the phone: the day's activity counts offline too.
  const estimate = useEnergyEstimate({ enabled: true });
  const todayEnergy = todayEnergyDay(estimate.data, today);
  const exerciseKcal = todayEnergy?.activityKcal ?? 0;
  const addMeal = () => router.push('/nutrition/ingredient-search');
  const right = <Text style={[styles.add, { color: theme.colors.accentText }]}>{L().accueil.calories.addMeal}</Text>;

  if (log.isError && !log.data) {
    return (
      <Tile
        label={L().accueil.cards.calories}
        right={right}
        accessibilityLabel={L().accueil.loadFailedLabel(L().accueil.cards.calories)}
        onPress={() => void log.refetch()}
      >
        <TileMessage text={L().accueil.calories.loadFailed} action={L().common.retry} />
      </Tile>
    );
  }

  const totals = log.data?.totals ?? { calories: 0, protein: 0, carbs: 0, fat: 0 };
  const targets = me.data?.nutritionTargets ?? null;

  if (me.isLoading || log.isLoading) {
    return (
      <Tile
        label={L().accueil.cards.calories}
        right={right}
        accessibilityLabel={L().accueil.loadingLabel(L().accueil.cards.calories)}
        onPress={addMeal}
      >
        <Text style={[styles.figure, { color: theme.colors.inkSecondary }]}>…</Text>
      </Tile>
    );
  }
  if (me.isError && !me.data) {
    return (
      <Tile
        label={L().accueil.cards.calories}
        right={right}
        accessibilityLabel={L().accueil.loadFailedLabel(L().accueil.cards.calories)}
        onPress={() => void me.refetch()}
      >
        <TileMessage text={L().accueil.calories.targetsFailed} action={L().common.retry} />
      </Tile>
    );
  }

  if (!targets) {
    return (
      <Tile
        label={L().accueil.cards.calories}
        right={right}
        accessibilityLabel={L().accueil.calories.noTargetsLabel(formatNumber(totals.calories))}
        onPress={() => router.navigate({ pathname: '/sante', params: { tab: 'apercu', n: String(Date.now()) } })}
      >
        <Text style={[styles.figure, { color: theme.colors.inkPrimary }]}>
          {formatNumber(totals.calories)} <Text style={[styles.unit, { color: theme.colors.inkSecondary }]}>kcal</Text>
        </Text>
        <TileMessage text={L().accueil.calories.setTargets} accent />
      </Tile>
    );
  }

  const resting = restingKcal(me.data?.personalInfo, todayEnergy?.bmrKcal, estimate.data?.calibration?.factor);
  const budget = calorieBudget(targets.calories, totals.calories, exerciseKcal, resting);
  const adjusted = exerciseAdjustedTargets(targets, exerciseKcal);
  const over = budget.over;
  // Orange: part of the deficit eaten; red: past maintenance (Mel, 2026-10-04).
  const overColor = budget.level === 'deficit-eaten' ? theme.colors.caution : theme.colors.danger;
  const ringColor = over ? overColor : theme.colors.accent;
  // Yellow text reads badly on a light card: the darker gold for the figure.
  const overText = budget.level === 'deficit-eaten' ? theme.colors.warning : theme.colors.danger;
  const figure = formatNumber(Math.abs(budget.remaining));
  const spoken = over
    ? L().accueil.calories.overLabel(figure, budget.level === 'deficit-eaten')
    : L().accueil.calories.leftLabel(figure, formatNumber(budget.budget));

  return (
    <Tile label={L().accueil.cards.calories} right={right} accessibilityLabel={spoken} onPress={addMeal}>
      <View style={styles.body}>
        <Ring size={92} stroke={11} ratio={budget.ratio} color={ringColor} track={theme.colors.surfaceOverlay}>
          <Text style={[styles.ringValue, { color: over ? overText : theme.colors.inkPrimary }]}>{figure}</Text>
          <Text style={[styles.ringLabel, { color: theme.colors.inkSecondary }]}>
            {over ? L().accueil.calories.over : L().accueil.calories.left}
          </Text>
        </Ring>
        <View style={styles.gauges}>
          <MacroGauge
            label={L().common.macros.protein}
            gauge={gauge(totals.protein, adjusted.protein)}
            color={theme.colors.series1}
          />
          <MacroGauge
            label={L().common.macros.carbs}
            gauge={gauge(totals.carbs, adjusted.carbs)}
            color={theme.colors.series2}
          />
          <MacroGauge
            label={L().common.macros.fat}
            gauge={gauge(totals.fat, adjusted.fat)}
            color={theme.colors.series3}
          />
        </View>
      </View>
    </Tile>
  );
}

const styles = StyleSheet.create({
  add: {
    fontSize: 12,
    fontWeight: '600',
  },
  body: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  ringValue: {
    fontSize: 15,
    fontWeight: '800',
  },
  ringLabel: {
    fontSize: 10,
  },
  gauges: {
    flex: 1,
    gap: 8,
  },
  figure: {
    fontSize: 20,
    fontWeight: '800',
  },
  unit: {
    fontSize: 12,
    fontWeight: '400',
  },
});
