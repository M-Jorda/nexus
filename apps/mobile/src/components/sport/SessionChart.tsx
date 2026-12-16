import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { routineChange, type RoutineSeries, type SessionMeasure } from '../../lib/session-progress';
import { formatNumber } from '../../i18n/format';
import { useTheme } from '../../theme/useTheme';

// DESIGN.md v2 → Session chart: one line per routine in series order, no
// axes on the tile; the Sport card version may show light guides. X = the
// session's rank among the routine's last sessions (right-aligned), so every
// routine ends on the right edge. Hidden from TalkBack (the tile speaks).
export function SessionChart({
  series,
  height,
  guides = false,
  minSpan = 0,
}: {
  series: RoutineSeries[];
  height: number;
  guides?: boolean;
  minSpan?: number;
}) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const colors = [
    theme.colors.series1,
    theme.colors.series2,
    theme.colors.series3,
    theme.colors.series4,
    theme.colors.series5,
  ];
  const values = series.flatMap((routine) => routine.points.map((point) => point.value));
  const slots = Math.max(2, ...series.map((routine) => routine.points.length));
  const pad = 4;

  let paths: Array<{ d: string; color: string; last: [number, number] | null }> = [];
  if (width > 0 && values.length > 0) {
    // At least minSpan high: a small dip stays small instead of filling the chart.
    const low = Math.min(...values);
    const high = Math.max(...values);
    const span = Math.max(high - low, minSpan) || 1;
    const min = (low + high) / 2 - span / 2;
    const x = (slot: number) => pad + (slot / (slots - 1)) * (width - pad * 2);
    const y = (value: number) => pad + (1 - (value - min) / span) * (height - pad * 2);
    paths = series.map((routine, index) => {
      const offset = slots - routine.points.length;
      const coords = routine.points.map((point, i) => [x(offset + i), y(point.value)] as [number, number]);
      const d = coords.map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ');
      return { d, color: colors[index % colors.length]!, last: coords[coords.length - 1] ?? null };
    });
  }

  return (
    <View
      style={{ height }}
      importantForAccessibility="no-hide-descendants"
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {width > 0 ? (
        <Svg width={width} height={height}>
          {guides
            ? [0.25, 0.5, 0.75].map((ratio) => (
                <Line
                  key={ratio}
                  x1={0}
                  x2={width}
                  y1={height * ratio}
                  y2={height * ratio}
                  stroke={theme.colors.borderHairline}
                  strokeWidth={1}
                />
              ))
            : null}
          {paths.map((path, index) =>
            path.d.includes('L') ? (
              <Path
                key={index}
                d={path.d}
                stroke={path.color}
                strokeWidth={2.2}
                fill="none"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ) : path.last ? (
              <Circle key={index} cx={path.last[0]} cy={path.last[1]} r={3} fill={path.color} />
            ) : null,
          )}
        </Svg>
      ) : null}
    </View>
  );
}

// With `measure`, each routine's change in % beside its name (green up, red
// down) — a small change the line can't show.
export function SessionLegend({ series, measure }: { series: RoutineSeries[]; measure?: SessionMeasure }) {
  const theme = useTheme();
  const colors = [
    theme.colors.series1,
    theme.colors.series2,
    theme.colors.series3,
    theme.colors.series4,
    theme.colors.series5,
  ];
  return (
    <View style={styles.legend} importantForAccessibility="no-hide-descendants">
      {series.map((routine, index) => {
        const change = measure ? routineChange(routine, measure) : null;
        return (
          <View key={routine.name} style={[styles.legendItem, change !== null && styles.legendWide]}>
            <View style={[styles.dot, { backgroundColor: colors[index % colors.length] }]} />
            <Text style={[styles.legendText, { color: theme.colors.inkSecondary }]} numberOfLines={1}>
              {routine.name}
            </Text>
            {change !== null ? (
              <Text
                style={[
                  styles.change,
                  {
                    color:
                      change > 0.005 ? theme.colors.success : change < -0.005 ? theme.colors.danger : theme.colors.inkSecondary,
                  },
                ]}
              >
                {`${change > 0.005 ? '+' : change < -0.005 ? '−' : '±'}${formatNumber(Math.abs(change), Math.abs(change) < 10 ? 2 : 1)} %`}
              </Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 8,
    rowGap: 2,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: 110,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 11,
    flexShrink: 1,
  },
  legendWide: {
    maxWidth: 200,
  },
  change: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
