import { StyleSheet, Text, View } from 'react-native';
import { loadInUnit, type ExerciseLoadUnit, type ExerciseRecord } from '@nexus/types';
import { formatDate, formatNumber } from '../../i18n/format';
import { formatMetricValue } from '../../lib/progression';
import { weightUnit } from '../../lib/units';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// « 100 », « 82,5 », « 1,25 ».
function loadNumber(value: number): string {
  if (Number.isInteger(value)) return formatNumber(value, 0);
  return formatNumber(value, Math.abs(value * 10 - Math.round(value * 10)) < 1e-6 ? 1 : 2);
}

// A record's value, with a load in the exercise's own unit.
export function recordValueText(record: ExerciseRecord, unit: ExerciseLoadUnit): string {
  switch (record.kind) {
    case 'e1rm':
    case 'heaviest':
    case 'volume':
      return `${loadNumber(loadInUnit(record.value, unit))} ${unit}`;
    case 'reps':
      return formatMetricValue('MAX_REPS', record.value);
    case 'duration':
      return formatMetricValue('MAX_DURATION_SEC', record.value);
    case 'distance':
      return `${formatNumber(record.value / 1000, 2)} km`;
    default:
      return formatMetricValue('BEST_PACE_SEC_PER_KM', record.value);
  }
}

// Story 32.1 (b) — the records of the exercise, with the day each was reached.
export function ExerciseRecordsCard({
  records,
  loadUnit,
}: {
  records: ExerciseRecord[];
  loadUnit: ExerciseLoadUnit | null | undefined;
}) {
  const theme = useTheme();
  const texts = L().sport.exerciseSheet;
  const unit = loadUnit ?? weightUnit();
  return (
    <View
      style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
    >
      <Text style={[styles.title, { color: theme.colors.inkSecondary }]}>{texts.recordsTitle}</Text>
      {records.length === 0 ? (
        <Text style={[styles.empty, { color: theme.colors.inkSecondary }]}>{texts.noRecords}</Text>
      ) : (
        records.map((record) => {
          const date = formatDate(record.date, { day: 'numeric', month: 'short', year: 'numeric' });
          const label = texts.recordKinds[record.kind];
          const value = recordValueText(record, unit);
          return (
            <Text
              key={record.kind}
              accessibilityLabel={texts.recordLine(label, value, date)}
              style={[styles.line, { color: theme.colors.inkPrimary }]}
            >
              <Text style={{ color: theme.colors.inkSecondary }}>{label} </Text>
              {value}
              <Text style={{ color: theme.colors.inkSecondary }}>{` · ${date}`}</Text>
            </Text>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 6, marginTop: 12 },
  title: { fontSize: 12, fontWeight: '500', letterSpacing: 0.5 },
  empty: { fontSize: 14 },
  line: { fontSize: 15 },
});
