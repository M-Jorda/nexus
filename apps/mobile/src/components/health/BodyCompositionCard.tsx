import { useMemo, useState } from 'react';
import { excludedFromProgress } from '@nexus/types';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useWorkoutsList } from '../../hooks/useTraining';
import { ANSWERED_BY } from '../../ai/ai-json';
import { ensureHealthAccess, openHealthSettings } from '../../lib/health-connect';
import { keepReadings, readRenphoImages, recordBodyFromHealth, useBodyDays } from '../../health/body-composition';
import { BODY_FIELDS, BODY_LABELS, bodyInsights, formatBodyValue } from '../../health/body-rules';
import { todayDateKey } from '../../lib/format';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';
import { formatDate } from '../../i18n/format';

// Mel, 2026-11-03 — Santé → Poids, « Composition »: the Renpho scale's last
// measures and what they say — fat or muscle lost, a jump that is water,
// the protein for the lean mass, the measured metabolism (used by the day's
// targets), muscle against the sets done, the month's visceral fat and
// metabolic age. Read on 7-day averages: bioimpedance moves with water.
export function BodyCompositionCard() {
  const theme = useTheme();
  const colors = theme.colors;
  const days = useBodyDays();
  const { data: workouts = [] } = useWorkoutsList();
  const [busy, setBusy] = useState(false);
  const today = todayDateKey();

  const insights = useMemo(() => {
    const setsByDay: Record<string, number> = {};
    for (const workout of workouts) {
      const done = workout.exercises
        .filter((entry) => !excludedFromProgress(entry.section))
        .reduce((sum, entry) => sum + entry.sets.filter((set) => set.completedAt).length, 0);
      if (done > 0) setsByDay[workout.date] = (setsByDay[workout.date] ?? 0) + done;
    }
    return bodyInsights(days, today, setsByDay);
  }, [days, workouts, today]);

  async function importImages(): Promise<void> {
    setBusy(true);
    let outcome: Awaited<ReturnType<typeof readRenphoImages>>;
    try {
      outcome = await readRenphoImages();
    } finally {
      setBusy(false);
    }
    if (outcome.kind === 'cancelled') return;
    if (outcome.kind === 'failed') {
      Alert.alert(L().poids.composition.readFailed, outcome.message);
      return;
    }
    const { readings, unreadable } = outcome;
    const notRead = unreadable ? L().poids.composition.unreadable(unreadable) : '';
    if (readings.length === 0) {
      Alert.alert(L().poids.composition.nothing, L().poids.composition.pickHint(notRead));
      return;
    }
    const text = readings
      .map((reading) => {
        const day = formatDate(`${reading.date}T12:00:00`, {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
        });
        const values = BODY_FIELDS.filter((field) => reading.values[field] !== undefined)
          .map((field) => `${BODY_LABELS[field].label} ${formatBodyValue(field, reading.values[field]!)}`)
          .join(' · ');
        return `${day}${reading.dateGuessed ? L().poids.composition.noDate : ''}\n${values}`;
      })
      .join('\n\n');
    const by = [...new Set(readings.map((reading) => ANSWERED_BY[reading.by]))].join(', ');
    Alert.alert(
      L().poids.composition.read(readings.length),
      `${text}${notRead ? `\n\n${notRead}` : ''}\n\n${L().poids.composition.readBy(by)}`,
      [
        { text: L().common.cancel, style: 'cancel' },
        { text: L().common.save, onPress: () => void keepReadings(readings) },
      ],
    );
  }

  // Mel, 2026-11-03 — « Health Connect ne veut pas lire Renpho »: asks for
  // what NEXUS may still lack (body fat, lean mass… added on 03/11), then
  // says what it found — nothing at all means Renpho writes nothing there.
  async function reread(): Promise<void> {
    setBusy(true);
    let found: number | null;
    try {
      await ensureHealthAccess();
      found = await recordBodyFromHealth(90);
    } finally {
      setBusy(false);
    }
    if (found === null) {
      Alert.alert('Health Connect', L().poids.composition.hcFailed, [
        { text: 'OK' },
        { text: L().poids.composition.openHc, onPress: openHealthSettings },
      ]);
    } else if (found === 0) {
      Alert.alert(L().poids.composition.nothingFromScale, L().poids.composition.nothingInHc, [
        { text: 'OK' },
        { text: L().poids.composition.openHc, onPress: openHealthSettings },
      ]);
    } else {
      Alert.alert('Health Connect', L().poids.composition.found(found));
    }
  }

  const latest = insights.latest;
  const tone = { good: colors.successText, watch: colors.warning, neutral: colors.inkPrimary } as const;
  const line = (text: string | null, color = colors.inkPrimary) =>
    text ? <Text style={[styles.body, { color }]}>{text}</Text> : null;

  return (
    <View style={[styles.card, { backgroundColor: colors.surfaceRaised, borderColor: colors.borderHairline }]}>
      {latest ? (
        <>
          <Text style={[styles.hint, { color: colors.inkSecondary }]}>
            {L().poids.composition.latest(
              formatDate(`${latest.date}T12:00:00`, {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              }),
            )}
          </Text>
          <View style={styles.grid}>
            {BODY_FIELDS.filter((field) => latest.values[field] !== undefined).map((field) => (
              <View key={field} style={[styles.cell, { backgroundColor: colors.surfaceOverlay }]}>
                <Text style={[styles.cellLabel, { color: colors.inkSecondary }]}>{BODY_LABELS[field].label}</Text>
                <Text style={[styles.cellValue, { color: colors.inkPrimary }]}>
                  {formatBodyValue(field, latest.values[field]!)}
                </Text>
              </View>
            ))}
          </View>
          {insights.verdict ? (
            line(insights.verdict.text, tone[insights.verdict.tone])
          ) : (
            <Text style={[styles.hint, { color: colors.inkSecondary }]}>{L().poids.composition.needMore}</Text>
          )}
          {line(insights.water ? `💧 ${insights.water}` : null)}
          {insights.proteinGrams ? line(L().poids.composition.protein(insights.proteinGrams)) : null}
          {insights.measuredBmr ? line(L().poids.composition.bmr(insights.measuredBmr)) : null}
          {line(insights.training ? `🏋️ ${insights.training}` : null)}
          {line(insights.monthly ? `📅 ${insights.monthly}` : null)}
          <Text style={[styles.hint, { color: colors.inkSecondary }]}>{L().poids.composition.impedance}</Text>
        </>
      ) : (
        <Text style={[styles.body, { color: colors.inkSecondary }]}>{L().poids.composition.empty}</Text>
      )}

      <View style={styles.actions}>
        {busy ? <ActivityIndicator color={colors.accent} /> : null}
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          style={[styles.action, { borderColor: colors.accent }]}
          onPress={() => void importImages()}
        >
          <Text style={[styles.actionText, { color: colors.accentText }]}>{L().poids.composition.readImage}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={busy} style={styles.link} onPress={() => void reread()}>
          <Text style={[styles.actionText, { color: colors.accentText }]}>{L().poids.composition.reread}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, marginBottom: 12, borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 },
  hint: { fontSize: 13, lineHeight: 18 },
  body: { fontSize: 15, lineHeight: 21 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, minWidth: '30%', flexGrow: 1 },
  cellLabel: { fontSize: 11 },
  cellValue: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  actions: { gap: 4, alignItems: 'flex-start' },
  action: { minHeight: 44, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 14, justifyContent: 'center' },
  actionText: { fontSize: 15, fontWeight: '600' },
  link: { minHeight: 44, justifyContent: 'center' },
});
