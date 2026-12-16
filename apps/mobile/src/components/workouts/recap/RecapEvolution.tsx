import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { barShares, blockChange, entryBlocks, type WorkoutLog } from '@nexus/types';
import { L } from '../../../i18n';
import { useTheme } from '../../../theme/useTheme';
import type { Tile } from './RecapTiles';
import { TrendMark, trendLabel } from './TrendMark';
import { Verdict } from './Verdict';

// « Voir l'évolution »: one pair of bars per compared exercise or superset,
// grey last time, orange today.
export function RecapEvolution({
  workout,
  changes,
  verdict,
  date,
  tiles,
  records,
}: {
  workout: WorkoutLog;
  changes: ReadonlyMap<string, number>;
  verdict: number | null;
  // The compared session's, as shown.
  date: string;
  tiles: Tile[];
  // The exercises holding a record in this session.
  records: ReadonlySet<string>;
}) {
  const theme = useTheme();
  const t = L().sport.recap;
  const secondary = { color: theme.colors.inkSecondary };
  const totals = tiles
    .flatMap((tile) => [`${tile.value} ${tile.unit}`, tile.extra])
    .filter(Boolean)
    .join(' · ');
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={[styles.session, secondary]}>{workout.name}</Text>
      <View style={styles.head}>
        {verdict === null ? null : <Verdict change={verdict} date={date} large />}
        <Text style={[styles.totals, secondary]}>{totals}</Text>
      </View>
      <View style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderRadius: theme.rounded.md }]}>
        <Text style={[styles.eyebrow, secondary]}>{t.against(date.toUpperCase())}</Text>
        <Text style={[styles.legend, secondary]}>{t.legend}</Text>
        {entryBlocks(workout.exercises).map((block) => {
          const change = blockChange(block, changes);
          if (change === null) return null;
          const name = block.map((entry) => entry.exercise.name).join(' + ');
          const record = block.some((entry) => records.has(entry.exercise.id));
          const shares = barShares(change);
          return (
            <View
              key={block[0]!.supersetId ?? block[0]!.id}
              accessible
              accessibilityLabel={[name, trendLabel(change), record ? t.record : null].filter(Boolean).join(', ')}
              style={styles.pair}
            >
              <View style={styles.pairTop}>
                <Text numberOfLines={2} style={[styles.name, { color: theme.colors.inkPrimary }]}>
                  {record ? '🏆 ' : ''}
                  {name}
                </Text>
                <TrendMark change={change} form="signed" style={styles.mark} />
              </View>
              <View
                style={[styles.bar, { width: `${shares.before * 100}%`, backgroundColor: theme.colors.inkDisabled }]}
              />
              <View style={[styles.bar, { width: `${shares.now * 100}%`, backgroundColor: theme.colors.accent }]} />
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingVertical: 12, paddingBottom: 24 },
  session: { fontSize: 13, marginHorizontal: 16 },
  head: { marginHorizontal: 16, marginTop: 8, marginBottom: 12, gap: 8 },
  totals: { fontSize: 14, fontVariant: ['tabular-nums'] },
  card: { marginHorizontal: 12, padding: 12 },
  eyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  legend: { fontSize: 11 },
  pair: { marginTop: 14, gap: 3 },
  pairTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  name: { flex: 1, fontSize: 13 },
  mark: { fontSize: 13 },
  bar: { height: 8, borderRadius: 4 },
});
