import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { WeightLog } from '@nexus/types';
import { formatCm, formatKg } from '../../lib/format';
import { shortDayLabel } from '../../lib/display';
import { mondayOfKey } from '../../lib/week';
import { shortWeekLabel } from '../../lib/weight-weeks';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';
import { formatWeight } from '../../lib/units';

const SHOWN_WEEKS = 4;

interface WeekGroup {
  monday: string;
  logs: WeightLog[];
  // Over the day's last weigh-ins (the ones that count).
  averageKg: number | null;
}

// Mel, 2026-10-06 — the weigh-ins one card per week, its mean and the change
// from the week before at the top: one long column made nobody want to look.
// Mel, 2026-10-10 — « pouvoir fermer/ouvrir l'historique… ouvrir/fermer
// l'onglet de la semaine que je touche »: the whole history folds (closed at
// first), and each week folds under its header, its mean always shown.
export function WeighInsList({
  logs,
  counted,
  photoLogIds,
  onPress,
}: {
  // Newest first.
  logs: WeightLog[];
  counted: Set<string>;
  photoLogIds: Set<string>;
  onPress: (log: WeightLog) => void;
}) {
  const theme = useTheme();
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState(false);
  // The weeks unfolded; the latest at first.
  const [unfolded, setUnfolded] = useState<Set<string> | null>(null);

  const groups: WeekGroup[] = [];
  for (const log of logs) {
    const monday = mondayOfKey(log.date);
    const last = groups[groups.length - 1];
    if (last && last.monday === monday) last.logs.push(log);
    else groups.push({ monday, logs: [log], averageKg: null });
  }
  for (const group of groups) {
    const kept = group.logs.filter((log) => counted.has(log.id));
    group.averageKg = kept.length > 0 ? kept.reduce((sum, log) => sum + log.weightKg, 0) / kept.length : null;
  }
  const shown = showAll ? groups : groups.slice(0, SHOWN_WEEKS);

  if (groups.length === 0) {
    return <Text style={[styles.empty, { color: theme.colors.inkDisabled }]}>{L().poids.chart.none}</Text>;
  }

  const weekOpen = (monday: string) => (unfolded ? unfolded.has(monday) : monday === groups[0]?.monday);
  function toggleWeek(monday: string): void {
    const next = new Set(unfolded ?? (groups[0] ? [groups[0].monday] : []));
    if (next.has(monday)) next.delete(monday);
    else next.add(monday);
    setUnfolded(next);
  }

  return (
    <View style={styles.list}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={L().poids.list.label(logs.length, open)}
        style={styles.toggle}
        onPress={() => setOpen((value) => !value)}
      >
        <Text style={[styles.eyebrow, { color: theme.colors.inkSecondary }]}>{L().poids.list.title(logs.length)}</Text>
        <Text style={[styles.chevron, { color: theme.colors.accentText }]}>{open ? '▾' : '▸'}</Text>
      </Pressable>
      {open
        ? shown.map((group, index) => {
            const previous = groups[index + 1]?.averageKg ?? null;
            const delta = group.averageKg !== null && previous !== null ? group.averageKg - previous : null;
            const unfoldedWeek = weekOpen(group.monday);
            return (
              <View
                key={group.monday}
                style={[
                  styles.card,
                  { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: unfoldedWeek }}
                  style={styles.header}
                  onPress={() => toggleWeek(group.monday)}
                >
                  <Text style={[styles.week, { color: theme.colors.inkPrimary }]}>
                    {unfoldedWeek ? '▾' : '▸'} {L().poids.list.weekOf(shortWeekLabel(group.monday))}
                    <Text style={[styles.count, { color: theme.colors.inkDisabled }]}>
                      {unfoldedWeek ? '' : L().poids.list.count(group.logs.length)}
                    </Text>
                  </Text>
                  <Text style={[styles.average, { color: theme.colors.inkSecondary }]}>
                    {group.averageKg !== null ? L().poids.list.average(formatKg(group.averageKg)) : ''}
                    {delta !== null ? (
                      <Text style={{ color: delta < 0 ? theme.colors.successText : theme.colors.accentText }}>
                        {`  ${delta > 0 ? '+' : delta < 0 ? '−' : '±'}${formatKg(Math.abs(delta))}`}
                      </Text>
                    ) : null}
                  </Text>
                </Pressable>
                {(unfoldedWeek ? group.logs : []).map((log) => {
                  const kept = counted.has(log.id);
                  return (
                    <Pressable
                      key={log.id}
                      accessibilityRole="button"
                      accessibilityLabel={L().poids.list.entry(shortDayLabel(log.date), formatKg(log.weightKg))}
                      style={[styles.row, { borderTopColor: theme.colors.borderHairline }]}
                      onPress={() => onPress(log)}
                    >
                      <Text
                        style={[styles.day, { color: kept ? theme.colors.inkSecondary : theme.colors.inkDisabled }]}
                      >
                        {shortDayLabel(log.date)}
                      </Text>
                      <Text style={[styles.extra, { color: theme.colors.inkDisabled }]} numberOfLines={1}>
                        {log.waistCm != null ? `${formatCm(log.waistCm)} cm` : ''}
                        {photoLogIds.has(log.id) ? '  📷' : ''}
                        {kept ? '' : L().poids.list.replaced}
                      </Text>
                      <Text style={[styles.kg, { color: kept ? theme.colors.inkPrimary : theme.colors.inkDisabled }]}>
                        {formatWeight(log.weightKg)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            );
          })
        : null}
      {open && groups.length > SHOWN_WEEKS ? (
        <Pressable accessibilityRole="button" style={styles.more} onPress={() => setShowAll((value) => !value)}>
          <Text style={{ color: theme.colors.accentText, fontWeight: '600' }}>
            {showAll ? L().poids.list.fewer : L().poids.list.older(groups.length - SHOWN_WEEKS)}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { marginHorizontal: 16, gap: 10, marginBottom: 20 },
  eyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  empty: { fontSize: 13, paddingHorizontal: 16, paddingVertical: 8 },
  card: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingTop: 4, paddingBottom: 2 },
  toggle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 },
  chevron: { fontSize: 16, fontWeight: '700' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 40,
    marginBottom: 2,
  },
  count: { fontSize: 12, fontWeight: '400' },
  week: { fontSize: 14, fontWeight: '700' },
  average: { fontSize: 13, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44, borderTopWidth: StyleSheet.hairlineWidth, gap: 8 },
  day: { width: 92, fontSize: 13 },
  extra: { flex: 1, fontSize: 12 },
  kg: { fontSize: 15, fontWeight: '700' },
  more: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
});
