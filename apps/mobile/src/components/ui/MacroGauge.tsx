import { StyleSheet, Text, View } from 'react-native';
import type { MacroGauge as Gauge } from '../../lib/nutrition-summary';
import { formatNumber } from '../../lib/display';
import { useTheme } from '../../theme/useTheme';

// DESIGN.md v2 → Macro gauge: label + "82/173 g", a 7 px bar on a surface
// track; over goal → alert and "185/173 g (+12)" (Mel, 2026-09-30: the goal
// stays in sight once passed).
// `track` defaults to surfaceRaised (on the Accueil tile's gradient); pass
// surfaceOverlay when the gauge sits on a surfaceRaised card.
export function MacroGauge({
  label,
  gauge,
  color,
  track,
}: {
  label: string;
  gauge: Gauge;
  color: string;
  track?: string;
}) {
  const theme = useTheme();
  const barColor = gauge.over ? theme.colors.danger : color;

  return (
    <View style={styles.gauge}>
      <View style={styles.row}>
        <Text style={[styles.label, { color: theme.colors.inkPrimary }]}>{label}</Text>
        <Text style={[styles.value, { color: gauge.over ? theme.colors.danger : theme.colors.inkSecondary }]}>
          {`${formatNumber(gauge.eaten)}/${formatNumber(gauge.goal)} g`}
          {gauge.over ? ` (+${formatNumber(-gauge.remaining)})` : ''}
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: track ?? theme.colors.surfaceRaised }]}>
        <View style={[styles.fill, { width: `${gauge.ratio * 100}%`, backgroundColor: barColor }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  gauge: {
    gap: 3,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
  },
  value: {
    fontSize: 11,
  },
  track: {
    height: 7,
    borderRadius: 4,
    overflow: 'hidden',
  },
  fill: {
    height: 7,
    borderRadius: 4,
  },
});
