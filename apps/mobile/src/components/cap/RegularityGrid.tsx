import { StyleSheet, Text, View } from 'react-native';
import { useSocleRegularity } from '../../hooks/useVoies';
import { livedDayKey } from '../../lib/format';
import { addDaysKey } from '../../lib/week';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

const DAYS = 28;

// Mel, 2026-10-10 — Cap, « Aujourd'hui »: each objective's last four weeks at
// a glance (Monday first), a filled square per day done; today ringed, the
// days to come empty.
export function RegularityGrid() {
  const theme = useTheme();
  const { data } = useSocleRegularity();
  if (!data || data.socles.length === 0) return null;
  const today = livedDayKey();
  const days = Array.from({ length: DAYS }, (_, i) => addDaysKey(data.from, i));

  return (
    <View
      style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
    >
      <Text style={[styles.eyebrow, { color: theme.colors.inkSecondary }]}>{L().cap.week.regularity}</Text>
      {data.socles.map((socle) => {
        const done = new Set(socle.done);
        const count = days.filter((day) => day <= today && done.has(day)).length;
        return (
          <View key={socle.id} style={styles.row} accessibilityLabel={L().cap.week.regularityOf(socle.name, count)}>
            <View style={styles.head}>
              <Text style={[styles.name, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                {socle.name}
              </Text>
              <Text style={[styles.count, { color: theme.colors.inkSecondary }]}>
                {count} j{socle.timesPerWeek ? ` · ${socle.timesPerWeek}×/sem` : ''}
              </Text>
            </View>
            <View style={styles.cells}>
              {days.map((day, index) => (
                <View
                  key={day}
                  style={[
                    styles.cell,
                    index % 7 === 0 && index > 0 && styles.weekGap,
                    {
                      backgroundColor:
                        day > today ? 'transparent' : done.has(day) ? theme.colors.accent : theme.colors.surfaceOverlay,
                      borderColor: day === today ? theme.colors.inkPrimary : 'transparent',
                    },
                  ]}
                />
              ))}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 20, padding: 14, gap: 10 },
  eyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  row: { gap: 4 },
  head: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  name: { flex: 1, fontSize: 14, fontWeight: '600' },
  count: { fontSize: 12 },
  cells: { flexDirection: 'row', gap: 2 },
  cell: { flex: 1, aspectRatio: 1, maxWidth: 12, borderRadius: 2, borderWidth: 1 },
  weekGap: { marginLeft: 4 },
});
