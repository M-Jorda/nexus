import { StyleSheet, Text, View } from 'react-native';
import type { ExerciseRecord } from '../../lib/exercise-insights';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-10-17 — the coach's point 4: a finished session's records, each
// with the best it beat (exercise-insights.ts, computed, not the AI's).
// Mel, 2026-10-21: and its victories (better than before, not a record).
function eyebrow(records: ExerciseRecord[]): string {
  const wins = records.filter((record) => record.kind === 'victory').length;
  const tops = records.length - wins;
  return L().sport.bits.records(tops, wins);
}
export function RecordsCard({ records }: { records: ExerciseRecord[] }) {
  const theme = useTheme();
  if (records.length === 0) return null;
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surfaceOverlay,
          borderRadius: theme.rounded.md,
          borderColor: theme.colors.accent,
        },
      ]}
    >
      <Text style={[styles.eyebrow, { color: theme.colors.accentText }]}>{eyebrow(records)}</Text>
      {records.map((record) => (
        <Text
          key={record.exerciseId}
          accessibilityLabel={`${record.kind === 'victory' ? 'Victoire' : 'Record'} : ${record.name}, ${record.text}`}
          style={[styles.line, { color: theme.colors.inkPrimary }]}
        >
          {record.kind === 'victory' ? '✨ ' : ''}
          <Text style={styles.name}>{record.name}</Text> · {record.text}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 12, marginBottom: 10, padding: 12, gap: 6, borderWidth: 1 },
  eyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  line: { fontSize: 13, lineHeight: 19 },
  name: { fontWeight: '700' },
});
