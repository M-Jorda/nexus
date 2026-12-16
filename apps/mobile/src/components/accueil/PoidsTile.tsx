import { StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { useMe } from '../../hooks/useUser';
import { useEnergyEstimate } from '../../hooks/useWeight';
import { formatSigned } from '../../lib/display';
import { pastDays, weightDelta } from '../../lib/energy-days';
import { todayDateKey } from '../../lib/format';
import { Tile } from './Tile';
import { Sparkline } from './Sparkline';
import { TileMessage } from './TileMessage';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';
import { formatDate, dayKeyDate } from '../../i18n/format';
import { formatWeight, weightNumber, weightUnit } from '../../lib/units';

// Accueil → Poids (DESIGN.md v2): this morning's weighed or estimated weight, the 7-day delta
// (green toward the Profil goal, neutral otherwise — DL-V2-27) and a 14-day
// sparkline. Missing profile / no weigh-in prompts never dead-end.
export function PoidsTile() {
  const theme = useTheme();
  const router = useRouter();
  const today = todayDateKey();
  // Computed on the phone (Story 27.1): no PC needed (Mel, 2026-10-04).
  const estimate = useEnergyEstimate({ enabled: true });
  const me = useMe();
  const openPoids = () => router.navigate({ pathname: '/sante', params: { tab: 'poids', n: String(Date.now()) } });

  if (estimate.isError && !estimate.data) {
    return (
      <Tile
        label={L().accueil.cards.poids}
        accessibilityLabel={L().accueil.loadFailedLabel(L().accueil.cards.poids)}
        onPress={() => void estimate.refetch()}
      >
        <TileMessage text={L().accueil.poids.loadFailed} action={L().common.retry} />
      </Tile>
    );
  }
  if (!estimate.data) {
    return (
      <Tile
        label={L().accueil.cards.poids}
        accessibilityLabel={L().accueil.loadingLabel(L().accueil.cards.poids)}
        onPress={openPoids}
      >
        <Text style={[styles.figure, { color: theme.colors.inkSecondary }]}>…</Text>
      </Tile>
    );
  }

  const missingProfile = estimate.data.missing.filter((field) => field in L().accueil.poids.missing);
  if (missingProfile.length > 0) {
    const text = L().accueil.poids.completeProfile(missingProfile.map((field) => L().accueil.poids.missing[field]!));
    return (
      <Tile
        label={L().accueil.cards.poids}
        accessibilityLabel={`${L().accueil.cards.poids}. ${text}`}
        onPress={() => router.push('/profile')}
      >
        <TileMessage text={text} accent />
      </Tile>
    );
  }
  const past = pastDays(estimate.data.days, today);
  if (estimate.data.missing.includes('weighIn') || past.length === 0) {
    const text = L().accueil.poids.firstWeighIn;
    return (
      <Tile
        label={L().accueil.cards.poids}
        accessibilityLabel={`${L().accueil.cards.poids}. ${text}`}
        onPress={openPoids}
      >
        <TileMessage text={text} accent />
      </Tile>
    );
  }

  const latest = past[past.length - 1]!;
  const targetKg = me.data?.personalInfo?.targetWeightKg ?? null;
  const delta = weightDelta(estimate.data.days, today, targetKg);
  const weighedToday = latest.date === today && latest.measuredWeightKg !== null;
  // Mel, 2026-10-21: the scale's figure when weighed this morning, and the
  // estimate (this morning's) beside it either way.
  const estimated = weightNumber(latest.estimatedWeightKg);
  const weight = weighedToday ? weightNumber(latest.measuredWeightKg!) : estimated;
  const lastWeighIn = [...past].reverse().find((day) => day.measuredWeightKg !== null) ?? null;
  const deltaText = delta ? formatSigned(delta.value, 1) : null;
  const spoken = L().accueil.poids.spoken(
    weight,
    weighedToday ? estimated : null,
    delta && Math.abs(delta.value) >= 0.05
      ? { down: delta.value < 0, amount: weightNumber(Math.abs(delta.value)) }
      : null,
  );

  return (
    <Tile
      label={L().accueil.cards.poids}
      right={
        deltaText ? (
          <Text
            style={[styles.delta, { color: delta?.towardGoal ? theme.colors.successText : theme.colors.inkSecondary }]}
          >
            {deltaText}
          </Text>
        ) : null
      }
      accessibilityLabel={spoken}
      onPress={openPoids}
    >
      <Text style={[styles.figure, { color: theme.colors.inkPrimary }]}>
        {weight} <Text style={[styles.unit, { color: theme.colors.inkSecondary }]}>{weightUnit()}</Text>
      </Text>
      <Sparkline values={past.slice(-14).map((day) => day.estimatedWeightKg)} color={theme.colors.accent} />
      <Text style={[styles.caption, { color: theme.colors.inkSecondary }]}>
        {weighedToday
          ? L().accueil.poids.weighedToday(estimated)
          : L().accueil.poids.estimatedToday(
              lastWeighIn
                ? {
                    kg: formatWeight(lastWeighIn.measuredWeightKg!),
                    day: formatDate(dayKeyDate(lastWeighIn.date), { day: '2-digit', month: '2-digit' }),
                  }
                : null,
            )}
      </Text>
    </Tile>
  );
}

const styles = StyleSheet.create({
  figure: {
    fontSize: 20,
    fontWeight: '800',
  },
  unit: {
    fontSize: 12,
    fontWeight: '400',
  },
  delta: {
    fontSize: 12,
    fontWeight: '700',
  },
  caption: {
    fontSize: 11,
    marginTop: 4,
  },
});
