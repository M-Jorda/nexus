import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { NutritionDaySummary } from '@nexus/types';
import { weekdayLetters, formatNumber } from '../../lib/display';
import { addDaysKey, mondayOfKey, weekKeys, weekLabel } from '../../lib/week';
import { calorieBudget } from '../../lib/nutrition-summary';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';
import { formatDate } from '../../i18n/format';

const CHART_HEIGHT = 96;

// Mel, 2026-09-26 — the week like the Accueil steps graph, with a ceiling
// not to exceed: each day's goal + that day's activity (workouts / steps,
// from the energy estimate), MyFitnessPal-style. Tap a day to see its
// entries; ‹ › weeks. Mel, 2026-10-10 — « orange pour ok, jaune pour
// au-dessus du déficit, rouge pour au-dessus du métabolisme »: as the day's
// ring (calorieBudget), the maintenance = the metabolism + the activity.
export function WeekStrip({
  selected,
  today,
  days,
  targetCalories,
  restingKcal,
  activity,
  onSelect,
}: {
  selected: string;
  today: string;
  days: NutritionDaySummary[] | undefined;
  // Mel, 2026-12-03: each day's own goal (a new goal leaves the past as it was).
  targetCalories: (date: string) => number | null;
  // The resting metabolism (kcal/day); null when unknown → orange or red.
  restingKcal: number | null;
  // Activity kcal per day (date → kcal), added to the goal.
  activity: Record<string, number>;
  onSelect: (date: string) => void;
}) {
  const theme = useTheme();
  const monday = mondayOfKey(selected);
  const keys = weekKeys(monday);
  const byDay = new Map((days ?? []).map((day) => [day.date, day.calories]));
  const isCurrentWeek = monday === mondayOfKey(today);
  const ceiling = (key: string) => {
    const goal = targetCalories(key);
    return goal === null ? null : goal + Math.round(activity[key] ?? 0);
  };
  const max = Math.max(1, ...keys.map((key) => byDay.get(key) ?? 0), ...keys.map((key) => (ceiling(key) ?? 0) * 1.15));
  const past = keys.filter((key) => key <= today);
  const logged = past.filter((key) => (byDay.get(key) ?? 0) > 0);
  const total = logged.reduce((sum, key) => sum + (byDay.get(key) ?? 0), 0);
  const hasGoal = keys.some((key) => targetCalories(key) !== null);
  const allowed = !hasGoal ? null : logged.reduce((sum, key) => sum + (ceiling(key) ?? 0), 0);
  const overDays = logged.filter((key) => {
    const limit = ceiling(key);
    return limit !== null && (byDay.get(key) ?? 0) > limit;
  }).length;

  function go(weeks: number): void {
    const target = addDaysKey(selected, weeks * 7);
    onSelect(target > today ? today : target);
  }

  return (
    <View
      style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
    >
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().repas.week.previous}
          style={styles.arrow}
          onPress={() => go(-1)}
        >
          <Icon name="chevronLeft" size={22} color={theme.colors.accentText} />
        </Pressable>
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>
          {isCurrentWeek ? L().repas.week.current : weekLabel(monday)}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().repas.week.next}
          accessibilityState={{ disabled: isCurrentWeek }}
          disabled={isCurrentWeek}
          style={[styles.arrow, isCurrentWeek && styles.disabled]}
          onPress={() => go(1)}
        >
          <Icon name="chevronRight" size={22} color={theme.colors.accentText} />
        </Pressable>
      </View>

      <View style={styles.chart}>
        {keys.map((key, index) => {
          const calories = byDay.get(key) ?? 0;
          const limit = ceiling(key);
          const level =
            limit === null || calories <= 0
              ? 'ok'
              : calorieBudget(targetCalories(key) ?? 0, calories, activity[key] ?? 0, restingKcal).level;
          const over = level !== 'ok';
          const levelColor =
            level === 'surplus' ? theme.colors.danger : level === 'deficit-eaten' ? theme.colors.caution : null;
          const isSelected = key === selected;
          const isFuture = key > today;
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected, disabled: isFuture }}
              accessibilityLabel={L().repas.week.dayLabel(
                formatDate(`${key}T00:00:00Z`, { timeZone: 'UTC', weekday: 'long', day: 'numeric' }),
                calories > 0 ? formatNumber(calories) : null,
                limit !== null ? formatNumber(limit) : null,
                over,
              )}
              disabled={isFuture}
              style={[styles.column, isSelected && { backgroundColor: theme.colors.surfaceOverlay }]}
              onPress={() => onSelect(key)}
            >
              <Text style={[styles.value, { color: levelColor ?? theme.colors.inkSecondary }]}>
                {calories > 0 ? formatNumber(calories) : ''}
              </Text>
              <View style={styles.barArea}>
                {limit !== null && !isFuture ? (
                  <View
                    style={[
                      styles.ceiling,
                      { bottom: Math.round((limit / max) * CHART_HEIGHT), backgroundColor: theme.colors.inkPrimary },
                    ]}
                  />
                ) : null}
                <View
                  style={[
                    styles.bar,
                    {
                      height: Math.max(calories > 0 ? 3 : 0, Math.round((calories / max) * CHART_HEIGHT)),
                      backgroundColor: levelColor ?? theme.colors.accent,
                    },
                  ]}
                />
              </View>
              <Text style={[styles.letter, { color: theme.colors.inkSecondary }]}>{weekdayLetters()[index]}</Text>
              <Text
                style={[
                  styles.dayNumber,
                  {
                    color: isSelected || key === today ? theme.colors.accentText : theme.colors.inkPrimary,
                    fontWeight: isSelected ? '800' : '500',
                  },
                  isFuture && styles.disabled,
                ]}
              >
                {Number(key.slice(8))}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.summary, { color: theme.colors.inkSecondary }]}>
        {logged.length === 0
          ? L().repas.week.empty
          : L().repas.week.summary(
              formatNumber(total),
              allowed !== null ? formatNumber(allowed) : null,
              formatNumber(total / logged.length),
              overDays,
            )}
      </Text>
      {hasGoal ? (
        <Text style={[styles.legend, { color: theme.colors.inkDisabled }]}>
          {L().repas.a11y.targetLegend}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 20, paddingVertical: 8, paddingHorizontal: 8, marginBottom: 12 },
  header: { flexDirection: 'row', alignItems: 'center' },
  arrow: { width: 48, height: 40, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.35 },
  title: { flex: 1, textAlign: 'center', fontSize: 15, fontWeight: '700' },
  chart: { flexDirection: 'row', marginTop: 4 },
  column: { flex: 1, alignItems: 'center', borderRadius: 10, paddingVertical: 4 },
  value: { fontSize: 9, height: 12, fontVariant: ['tabular-nums'] },
  barArea: { width: '100%', height: CHART_HEIGHT, alignItems: 'center', justifyContent: 'flex-end' },
  bar: { width: 14, borderRadius: 4 },
  ceiling: { position: 'absolute', width: 22, height: 2, borderRadius: 1 },
  letter: { fontSize: 11, fontWeight: '700', marginTop: 4 },
  dayNumber: { fontSize: 12 },
  summary: { fontSize: 12, textAlign: 'center', marginTop: 6 },
  legend: { fontSize: 11, textAlign: 'center', marginTop: 2 },
});
