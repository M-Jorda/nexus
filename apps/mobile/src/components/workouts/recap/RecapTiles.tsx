import { StyleSheet, Text, View } from 'react-native';
import { sessionTotals, trendOf, type ChangeTrend, type WorkoutLog } from '@nexus/types';
import { L } from '../../../i18n';
import { useTheme } from '../../../theme/useTheme';
import { minutesOf, signed, volumeParts } from './recap-format';
import { useTrendColor } from './TrendMark';

export interface Tile {
  key: 'duration' | 'volume' | 'sets' | 'kcal';
  value: string;
  unit: string;
  // The second line; `trend` colours it (else muted).
  delta: string | null;
  trend?: ChangeTrend;
  extra?: string | null;
}

const ARROWS = { up: '▲', same: '=', down: '▼' } as const;

// Duration, volume, sets and calories, each against the compared session. What
// cannot be computed hides its delta, or its tile.
export function recapTiles(
  workout: WorkoutLog,
  previous: WorkoutLog | null,
  kcal: number | null,
  previousKcal: number | null,
  bpm: number | null,
): Tile[] {
  const t = L().sport.recap;
  const tiles: Tile[] = [];
  const minutes = minutesOf(workout);
  if (minutes !== null) {
    const before = previous ? minutesOf(previous) : null;
    tiles.push({
      key: 'duration',
      value: String(minutes),
      unit: t.minutes,
      delta: before === null ? null : signed(minutes - before),
    });
  }
  const totals = sessionTotals(workout.exercises);
  const beforeTotals = previous ? sessionTotals(previous.exercises) : null;
  if (totals.volumeKg > 0 || (beforeTotals?.volumeKg ?? 0) > 0) {
    const change =
      beforeTotals && beforeTotals.volumeKg > 0 ? trendOf((totals.volumeKg / beforeTotals.volumeKg - 1) * 100) : null;
    tiles.push({
      key: 'volume',
      ...volumeParts(totals.volumeKg),
      delta: change
        ? change.trend === 'same'
          ? ARROWS.same
          : `${ARROWS[change.trend]} ${t.percent(change.percent)}`
        : null,
      trend: change?.trend,
    });
  }
  const more = beforeTotals ? totals.sets - beforeTotals.sets : null;
  const trend: ChangeTrend | undefined = more === null ? undefined : more > 0 ? 'up' : more < 0 ? 'down' : 'same';
  tiles.push({
    key: 'sets',
    value: String(totals.sets),
    unit: t.sets(totals.sets),
    delta: trend ? (more === 0 ? ARROWS.same : `${ARROWS[trend]} ${Math.abs(more!)}`) : null,
    trend,
  });
  if (kcal !== null) {
    tiles.push({
      key: 'kcal',
      value: String(kcal),
      unit: t.kcal,
      delta: previous && previousKcal !== null ? signed(kcal - previousKcal) : null,
      extra: bpm === null ? null : t.bpm(bpm),
    });
  }
  return tiles;
}

export function RecapTiles({ tiles }: { tiles: Tile[] }) {
  const theme = useTheme();
  const color = useTrendColor();
  return (
    <View style={styles.row}>
      {tiles.map((tile) => (
        <View
          key={tile.key}
          accessible
          accessibilityLabel={[
            `${tile.value} ${tile.unit}`,
            tile.delta ? L().sport.recap.versus(tile.delta) : null,
            tile.extra,
          ]
            .filter(Boolean)
            .join(', ')}
          style={[styles.tile, { backgroundColor: theme.colors.surfaceRaised, borderRadius: theme.rounded.md }]}
        >
          <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.value, { color: theme.colors.inkPrimary }]}>
            {tile.value}
          </Text>
          <Text numberOfLines={1} style={[styles.unit, { color: theme.colors.inkSecondary }]}>
            {tile.unit}
          </Text>
          {tile.delta ? (
            <Text style={[styles.delta, { color: tile.trend ? color(tile.trend) : theme.colors.inkSecondary }]}>
              {tile.delta}
            </Text>
          ) : null}
          {tile.extra ? (
            <Text numberOfLines={1} style={[styles.delta, { color: theme.colors.inkSecondary }]}>
              {tile.extra}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, marginHorizontal: 12, marginBottom: 10 },
  tile: { flex: 1, alignItems: 'center', paddingVertical: 10, paddingHorizontal: 4 },
  value: { fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
  unit: { fontSize: 11 },
  delta: { fontSize: 12, fontVariant: ['tabular-nums'] },
});
