import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { readWidgetTimings, type WidgetTiming } from '../../widgets/widget-timings';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';
import { formatDate } from '../../i18n/format';

// Réglages → Diagnostic du widget: the last widget actions' times (the
// calendar widget felt slow, Mel 2026-09-30) — "à froid" when Android started
// NEXUS just for it.
export function WidgetTimingsSection() {
  const theme = useTheme();
  const [timings, setTimings] = useState<WidgetTiming[]>([]);

  useEffect(() => {
    void readWidgetTimings().then((list) => setTimings(list.slice(-8).reverse()));
  }, []);

  if (timings.length === 0) return null;
  return (
    <View style={styles.section}>
      {timings.map((timing) => (
        <Text key={timing.at} style={[styles.line, { color: theme.colors.inkSecondary }]}>
          {formatDate(timing.at, { hour: '2-digit', minute: '2-digit' })} ·{' '}
          {timing.action.replace('CalendarWidget ', '').replace('WIDGET_', '').toLowerCase()} ·{' '}
          {(timing.ms / 1000).toFixed(1)} s{timing.jsUpMs - timing.ms < 1500 ? L().socle.settings.cold : ''}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 4 },
  line: { fontSize: 12 },
});
