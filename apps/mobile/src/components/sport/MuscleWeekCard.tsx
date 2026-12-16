import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { WEEK_SETS, weekSetsLevel, type WorkoutLog } from '@nexus/types';
import { MUSCLE_LABELS } from '../../lib/muscles';
import { muscleWeekRows } from '../../lib/muscle-week';
import { weekBalance } from '../../lib/sport-insights';
import { todayDateKey } from '../../lib/format';
import { useEnergyEstimate } from '../../hooks/useWeight';
import { useTheme } from '../../theme/useTheme';
import { L, locale } from '../../i18n';
import { formatNumber } from '../../i18n/format';

// The bar's end: a little past the highest target.
const SCALE = 25;

// Mel, 2026-10-17 — the coach's point 4: the sets of the last 7 days per
// muscle (1 per set for a primary muscle, ½ for a secondary, as the coach
// counts). Only the muscles worked these 4 weeks: one never trained on
// purpose is not nagged about. Mel, 2026-10-21: each against Mel's own
// target (lib/muscle-week.ts) — the week's deficit and soreness, the
// muscle's progress or stall — and over it is orange, not red: a sign to
// watch, not a fault.
export function MuscleWeekCard({ workouts }: { workouts: WorkoutLog[] }) {
  const theme = useTheme();
  const { data: estimate } = useEnergyEstimate({ enabled: true });
  const rows = useMemo(() => {
    const today = todayDateKey();
    return muscleWeekRows(workouts, today, estimate ? weekBalance(estimate.days, today) : null).sort(
      (a, b) => b.sets - a.sets || MUSCLE_LABELS[a.muscle].localeCompare(MUSCLE_LABELS[b.muscle], locale()),
    );
  }, [workouts, estimate]);
  if (rows.length === 0) return null;

  const tone = { under: theme.colors.inkSecondary, in: theme.colors.success, over: theme.colors.warning } as const;
  const word = L().sport.bits.zone;
  const percent = (sets: number) => `${(Math.min(sets, SCALE) / SCALE) * 100}%` as const;

  return (
    <View
      style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
    >
      <Text accessibilityRole="header" style={[styles.title, { color: theme.colors.inkPrimary }]}>
        {L().sport.bits.muscleWeek}
      </Text>
      <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
        {L().sport.bits.zoneHint(WEEK_SETS.low, WEEK_SETS.high)}
      </Text>
      {rows.map(({ muscle, sets, target }) => {
        const level = weekSetsLevel(sets, target);
        const shown = formatNumber(Math.round(sets * 2) / 2, Number.isInteger(Math.round(sets * 2) / 2) ? 0 : 1);
        return (
          <View
            key={muscle}
            accessible
            accessibilityLabel={L().sport.bits.muscleSets(
              MUSCLE_LABELS[muscle],
              shown,
              word[level],
              target.low,
              target.high,
            )}
            style={styles.item}
          >
            <View style={styles.row}>
              <Text style={[styles.muscle, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                {MUSCLE_LABELS[muscle]}
              </Text>
              <View style={[styles.track, { backgroundColor: theme.colors.surfaceOverlay }]}>
                <View
                  style={[
                    styles.target,
                    {
                      left: percent(target.low),
                      width: percent(target.high - target.low),
                      borderColor: theme.colors.success,
                    },
                  ]}
                />
                <View style={[styles.fill, { width: percent(sets), backgroundColor: tone[level] }]} />
              </View>
              <Text style={[styles.sets, { color: tone[level] }]}>{shown}</Text>
            </View>
            {target.reasons.length > 0 ? (
              <Text style={[styles.reason, { color: theme.colors.inkSecondary }]}>
                Zone {target.low}–{target.high} : {target.reasons.join(' · ')}
              </Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, marginBottom: 12, padding: 12, borderRadius: 16, borderWidth: 1, gap: 8 },
  title: { fontSize: 15, fontWeight: '700' },
  hint: { fontSize: 12 },
  item: { gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 22 },
  reason: { fontSize: 11, marginLeft: 118 },
  muscle: { width: 110, fontSize: 13 },
  track: { flex: 1, height: 10, borderRadius: 5, overflow: 'hidden' },
  target: { position: 'absolute', top: 0, bottom: 0, borderLeftWidth: 1.5, borderRightWidth: 1.5, opacity: 0.8 },
  fill: { height: 10, borderRadius: 5 },
  sets: { width: 34, fontSize: 13, fontWeight: '700', textAlign: 'right' },
});
