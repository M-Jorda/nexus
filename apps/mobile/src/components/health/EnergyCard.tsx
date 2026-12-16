import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { KCAL_PER_KG, type EnergyEstimateResponse } from '@nexus/types';
import { formatKg } from '../../lib/format';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';
import { formatNumber } from '../../i18n/format';
import { weightUnit } from '../../lib/units';

// Replaying 29 evenings (2026-11-02): the next morning's weigh-in came 0,36 kg
// from the estimate on average, up to 1 kg — water; a range says it better.
const margin = () => `±0${L().common.decimal}5`;

const kcal = (value: number) => `${formatNumber(value)} kcal`;

// Story 13.3 — today's estimated weight, the day's balance and the real daily
// expenditure (recalibrated from the weigh-ins once there is enough data).
export function EnergyCard({
  estimate,
  targetCalories = null,
}: {
  estimate: EnergyEstimateResponse;
  // The day's goal: what tomorrow is read against while the day goes on.
  targetCalories?: number | null;
}) {
  const theme = useTheme();
  const router = useRouter();
  const today = estimate.days[estimate.days.length - 1];
  const blocking = estimate.missing.filter((field) => field !== 'sex');

  if (!today || blocking.length > 0) {
    const onlyWeighIn = blocking.length === 1 && blocking[0] === 'weighIn';
    const fields = (blocking.length > 0 ? blocking : estimate.missing)
      .map((field) => L().energie.card.missing[field])
      .join(', ');
    return (
      <Pressable
        accessibilityRole="button"
        disabled={onlyWeighIn}
        style={[styles.card, { backgroundColor: theme.colors.surfaceOverlay, borderRadius: theme.rounded.md }]}
        onPress={() => router.push('/profile')}
      >
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().energie.card.title}</Text>
        <Text style={[styles.text, { color: theme.colors.inkSecondary }]}>
          {onlyWeighIn ? L().energie.card.firstWeighIn : L().energie.card.completeProfile(fields)}
        </Text>
      </Pressable>
    );
  }

  const calibration = estimate.calibration;
  // Today is still being logged: what was eaten so far, no balance yet.
  const balance = today.intakeKcal === null || today.partial ? null : today.intakeKcal - today.tdeeKcal;
  // Mel, 2026-11-02 — tomorrow morning if the day ends at the goal (« si tu ne
  // manges plus rien » read a noon's breakfast against a whole day's spending);
  // past the goal, what was really eaten. Without a goal, once at least a meal
  // is logged, only what was eaten.
  const assumed = targetCalories ? Math.max(today.intakeKcal ?? 0, targetCalories) : today.intakeKcal;
  const tomorrow =
    assumed === null
      ? null
      : today.estimatedWeightKg + (assumed - today.tdeeKcal * (calibration?.projectionFactor ?? 1)) / KCAL_PER_KG;
  const weighed = today.measuredWeightKg !== null;
  const pace = calibration?.weeklyChangeKg ?? null;
  const source =
    today.activitySource === 'steps'
      ? L().energie.card.withSteps
      : today.activitySource === 'workouts'
        ? L().energie.card.withWorkouts
        : '';
  // Mel, 2026-10-06: the weight big, the day in three figures — a paragraph
  // nobody wanted to read before.
  return (
    <View style={[styles.card, { backgroundColor: theme.colors.surfaceOverlay, borderRadius: theme.rounded.md }]}>
      {/* Mel, 2026-10-21 — « ce matin ou demain ? »: a day's estimate is its morning weight. */}
      <Text style={[styles.eyebrow, { color: theme.colors.inkSecondary }]}>
        {weighed ? L().energie.card.weighed : L().energie.card.estimated}
      </Text>
      <View style={styles.hero}>
        <Text style={[styles.big, { color: theme.colors.inkPrimary }]}>{formatKg(today.estimatedWeightKg)}</Text>
        <Text style={[styles.unit, { color: theme.colors.inkSecondary }]}>
          {weighed ? weightUnit() : `${weightUnit()} ${margin()}`}
        </Text>
      </View>
      {pace !== null ? (
        <Text style={[styles.hint, { color: theme.colors.inkPrimary }]}>
          {L().energie.card.pace(`${pace > 0 ? '+' : pace < 0 ? '−' : ''}${formatKg(Math.abs(pace))}`)}
        </Text>
      ) : null}
      {tomorrow !== null ? (
        <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
          {L().energie.card.tomorrow(formatKg(tomorrow), margin())}
          {targetCalories && (today.intakeKcal ?? 0) < targetCalories
            ? L().energie.card.ifGoal(kcal(targetCalories))
            : ''}
        </Text>
      ) : null}
      <View style={styles.stats}>
        <Stat label={L().energie.card.spent} value={kcal(today.tdeeKcal)} sub={source} />
        <Stat
          label={L().energie.card.eaten}
          value={today.intakeKcal !== null ? kcal(today.intakeKcal) : '—'}
          sub={today.partial ? L().energie.card.ongoing : ''}
        />
        <Stat
          label={L().energie.card.balance}
          value={balance !== null ? `${balance > 0 ? '+' : balance < 0 ? '−' : ''}${kcal(Math.abs(balance))}` : '—'}
          sub={
            balance === null
              ? L().energie.card.tonight
              : balance <= 0
                ? L().energie.card.deficit
                : L().energie.card.surplus
          }
          color={balance === null ? undefined : balance <= 0 ? theme.colors.successText : theme.colors.accentText}
        />
      </View>
      {today.watchKcal !== null ? (
        <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
          {L().energie.card.watch(kcal(today.watchKcal))}
        </Text>
      ) : null}
      <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
        {calibration?.learnedTdeeKcal
          ? L().energie.card.learned(kcal(calibration.learnedTdeeKcal))
          : L().energie.card.formula(calibration?.reason ?? '')}
      </Text>
      {calibration?.projectionFactor && !calibration.learnedTdeeKcal && calibration.projectionFactor !== 1 ? (
        <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
          {L().energie.card.projection(
            Math.round(Math.abs(1 - calibration.projectionFactor) * 100),
            calibration.projectionFactor < 1,
          )}
        </Text>
      ) : null}
      {estimate.missing.includes('sex') ? (
        <Text style={[styles.hint, { color: theme.colors.inkDisabled }]}>{L().energie.card.noSex}</Text>
      ) : null}
      <Text style={[styles.hint, { color: theme.colors.inkDisabled }]}>{L().energie.card.water()}</Text>
    </View>
  );
}

function Stat({ label, value, sub, color }: { label: string; value: string; sub: string; color?: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.stat, { backgroundColor: theme.colors.surfaceRaised, borderRadius: theme.rounded.md }]}>
      <Text style={[styles.statLabel, { color: theme.colors.inkSecondary }]}>{label}</Text>
      <Text
        style={[styles.statValue, { color: color ?? theme.colors.inkPrimary }]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
      {sub ? <Text style={[styles.statSub, { color: theme.colors.inkDisabled }]}>{sub}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    padding: 14,
    gap: 6,
    marginBottom: 12,
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
  },
  text: {
    fontSize: 13,
  },
  eyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  hero: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  big: { fontSize: 40, fontWeight: '800', letterSpacing: -1 },
  unit: { fontSize: 16, fontWeight: '600' },
  stats: { flexDirection: 'row', gap: 8, marginVertical: 4 },
  stat: { flex: 1, paddingVertical: 8, paddingHorizontal: 10, gap: 1 },
  statLabel: { fontSize: 11, fontWeight: '600' },
  statValue: { fontSize: 15, fontWeight: '700' },
  statSub: { fontSize: 11 },
  hint: {
    fontSize: 12,
  },
});
