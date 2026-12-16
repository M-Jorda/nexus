import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import type { ExerciseLoadUnit, ProgressMetric, ProgressPoint } from '@nexus/types';
import { formatMetricValue as formatInAppUnit } from '../../lib/progression';
import { withLoadUnit } from '../../lib/units';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

const HEIGHT = 160;
const PAD = 12;

// FR-31 progression line, one point per session (oldest → newest). Pace is
// drawn inverted so that "up" always means "better".
export function ProgressChart({
  metric,
  points,
  loadUnit,
}: {
  metric: ProgressMetric;
  points: ProgressPoint[];
  // Story 32.1: the exercise's own load unit (absent: the app's).
  loadUnit?: ExerciseLoadUnit | null;
}) {
  const formatMetricValue = (m: ProgressMetric, value: number) =>
    withLoadUnit(loadUnit, () => formatInAppUnit(m, value));
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const lowerIsBetter = metric === 'BEST_PACE_SEC_PER_KM';

  if (points.length === 0) {
    return <Text style={[styles.empty, { color: theme.colors.inkDisabled }]}>{L().sport.bits.noSet}</Text>;
  }

  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const x = (index: number) =>
    points.length === 1 ? width / 2 : PAD + (index * (width - 2 * PAD)) / (points.length - 1);
  const y = (value: number) => {
    // A flat series (or one point) sits mid-height, not on the "worst" edge.
    const ratio = span === 0 ? 0.5 : (value - min) / span;
    return PAD + (lowerIsBetter ? ratio : 1 - ratio) * (HEIGHT - 2 * PAD);
  };
  const path = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${x(index)},${y(point.value)}`).join(' ');
  const best = lowerIsBetter ? min : max;

  return (
    <View
      accessibilityLabel={L().sport.bits.chart(points.length, formatMetricValue(metric, best))}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {width > 0 ? (
        <Svg width={width} height={HEIGHT}>
          <Path d={path} stroke={theme.colors.accent} strokeWidth={2} fill="none" />
          {points.map((point, index) => (
            <Circle
              key={point.workoutId}
              cx={x(index)}
              cy={y(point.value)}
              r={point.value === best ? 5 : 3}
              fill={theme.colors.accent}
            />
          ))}
        </Svg>
      ) : (
        <View style={{ height: HEIGHT }} />
      )}
      <View style={styles.scale}>
        <Text style={[styles.scaleText, { color: theme.colors.inkSecondary }]}>
          moins bon {formatMetricValue(metric, lowerIsBetter ? max : min)}
        </Text>
        <Text style={[styles.scaleText, { color: theme.colors.inkSecondary }]}>
          record {formatMetricValue(metric, best)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    fontSize: 15,
    paddingVertical: 24,
    textAlign: 'center',
  },
  scale: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  scaleText: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
});
